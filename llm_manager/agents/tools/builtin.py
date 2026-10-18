"""Built-in tools for the Luminauto agent runtime.

Network access is guarded against SSRF (private/loopback/link-local hosts and
non-standard ports are rejected). Code execution mirrors the hardened sandbox
used by ``POST /api/code/run``.
"""

from __future__ import annotations

import ast
import asyncio
import html
import ipaddress
import logging
import math
import operator
import os
import re
import socket
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from typing import Any, Dict, List
from urllib.parse import urlparse

from llm_manager.agents.tools.base import RiskLevel, Tool, ToolResult, fail, ok

logger = logging.getLogger(__name__)

_UA = "Luminauto/1.0 (+https://luminallai.vercel.app)"
_MAX_FETCH_BYTES = 400_000


# ─── calculator ───────────────────────────────────────────────────────────────
_BINOPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_CONSTS = {"pi": math.pi, "e": math.e, "tau": math.tau}
_FUNCS = {
    "sqrt": math.sqrt,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "log": math.log,
    "log10": math.log10,
    "exp": math.exp,
    "abs": abs,
    "round": round,
    "floor": math.floor,
    "ceil": math.ceil,
    "min": min,
    "max": max,
    "pow": math.pow,
}


def _eval_node(node: ast.AST) -> Any:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant):
        if isinstance(node.value, (int, float)):
            return node.value
        raise ValueError("Sadece sayısal sabitler destekleniyor.")
    if isinstance(node, ast.BinOp) and type(node.op) in _BINOPS:
        return _BINOPS[type(node.op)](_eval_node(node.left), _eval_node(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY:
        return _UNARY[type(node.op)](_eval_node(node.operand))
    if isinstance(node, ast.Name) and node.id in _CONSTS:
        return _CONSTS[node.id]
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _FUNCS:
        return _FUNCS[node.func.id](*[_eval_node(a) for a in node.args])
    if isinstance(node, (ast.Tuple, ast.List)):
        return [_eval_node(e) for e in node.elts]
    raise ValueError("Desteklenmeyen ifade.")


def safe_eval(expression: str) -> float:
    tree = ast.parse(expression, mode="eval")
    return _eval_node(tree)


async def _calculator(expression: str) -> ToolResult:
    if not expression or len(expression) > 500:
        return fail("İfade boş veya çok uzun (maks 500 karakter).")
    try:
        value = safe_eval(expression)
    except Exception as exc:
        return fail(f"Hesaplanamadı: {exc}")
    return ok(f"{expression} = {value}", value=value)


# ─── current_time ─────────────────────────────────────────────────────────────
async def _current_time(tz: str = "UTC") -> ToolResult:
    now = datetime.now(timezone.utc)
    label = tz or "UTC"
    if str(tz).upper() in {"TR", "TRT", "ISTANBUL", "EUROPE/ISTANBUL"}:
        try:
            from zoneinfo import ZoneInfo

            now = datetime.now(ZoneInfo("Europe/Istanbul"))
            label = "Europe/Istanbul"
        except Exception:
            pass
    return ok(f"Şu anki zaman ({label}): {now.isoformat()}", iso=now.isoformat(), tz=label)


# ─── web_search ───────────────────────────────────────────────────────────────
async def _web_search(query: str, max_results: int = 5) -> ToolResult:
    if not query:
        return fail("Arama sorgusu boş.")
    count = max(1, min(int(max_results or 5), 8))

    def _run() -> List[Dict[str, str]]:
        from duckduckgo_search import DDGS

        with DDGS() as ddgs:
            return list(ddgs.text(query, max_results=count))

    try:
        results = await asyncio.to_thread(_run)
    except Exception as exc:
        return fail(f"Web araması başarısız: {exc}")

    if not results:
        return ok("Sonuç bulunamadı.", results=[])

    lines = []
    for idx, item in enumerate(results, 1):
        title = item.get("title", "")
        body = item.get("body", "")
        href = item.get("href", "")
        lines.append(f"{idx}. {title}\n   {body}\n   Kaynak: {href}")
    return ok("\n\n".join(lines), results=results)


# ─── web_fetch ────────────────────────────────────────────────────────────────
def is_public_http_url(url: str) -> bool:
    """Reject non-http schemes, private/loopback/reserved addresses and odd ports."""
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    if port not in {80, 443}:
        return False
    try:
        infos = socket.getaddrinfo(parsed.hostname, port, proto=socket.IPPROTO_TCP)
    except Exception:
        return False
    for info in infos:
        addr = info[4][0]
        try:
            ip = ipaddress.ip_address(addr)
        except ValueError:
            return False
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            return False
    return True


def _html_to_text(raw: str) -> str:
    text = re.sub(r"(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw)
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    text = html.unescape(text)
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text)
    return text.strip()


async def _web_fetch(url: str, max_chars: int = 6000) -> ToolResult:
    if not is_public_http_url(url):
        return fail("Geçersiz veya güvenlik açısından engellenen URL (yalnızca herkese açık http/https).")
    limit = max(500, min(int(max_chars or 6000), 20000))
    try:
        import httpx

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers={"User-Agent": _UA}) as client:
            response = await client.get(url)
            response.raise_for_status()
            content_type = response.headers.get("content-type", "")
            body = response.content[:_MAX_FETCH_BYTES]
    except Exception as exc:
        return fail(f"Sayfa alınamadı: {exc}")

    if "application/pdf" in content_type:
        return ok(
            f"PDF içeriği ({len(body)} bayt) indirildi ancak bu araç düz metin çıkaramıyor. URL: {url}",
            url=url,
            content_type=content_type,
        )

    text = _html_to_text(body.decode("utf-8", "ignore"))
    if not text:
        return fail("Sayfada okunabilir metin bulunamadı.")
    return ok(text[:limit], url=url, truncated=len(text) > limit)


# ─── python_exec ──────────────────────────────────────────────────────────────
_FORBIDDEN = [
    "os.system",
    "subprocess",
    "shutil",
    "eval(",
    "exec(",
    "__import__",
    "socket",
    "ctypes",
    "open(",
    "rmdir",
    "unlink",
]


async def _python_exec(code: str) -> ToolResult:
    if not code:
        return fail("Kod boş.")
    if len(code) > 20000:
        return fail("Kod 20.000 karakteri aşamaz.")
    if any(token in code for token in _FORBIDDEN):
        return fail("Yasaklı komut kullanımı tespit edildi.")

    def _run() -> ToolResult:
        temp_path = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False, encoding="utf-8") as tmp:
                tmp.write(code)
                temp_path = tmp.name
            safe_env = {
                "PATH": os.getenv("PATH", ""),
                "SystemRoot": os.getenv("SystemRoot", ""),
                "TEMP": tempfile.gettempdir(),
                "TMP": tempfile.gettempdir(),
                "PYTHONIOENCODING": "utf-8",
                "PYTHONUTF8": "1",
            }
            result = subprocess.run(
                [sys.executable, temp_path],
                capture_output=True,
                text=True,
                timeout=10,
                encoding="utf-8",
                env=safe_env,
                cwd=tempfile.gettempdir(),
            )
            output = (result.stdout or "") + (("\n[ERROR]\n" + result.stderr) if result.stderr else "")
            return ok(output[-20000:] or "Program başarılı (çıktı yok).")
        except subprocess.TimeoutExpired:
            return fail("Kod zaman aşımına uğradı (10s).")
        except Exception as exc:  # pragma: no cover - defensive
            logger.exception("python_exec hatası")
            return fail(f"Kod çalıştırılamadı: {exc}")
        finally:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except OSError:
                    pass

    return await asyncio.to_thread(_run)


def build_default_tools() -> List[Tool]:
    return [
        Tool(
            name="calculator",
            description="Matematiksel ifadeyi güvenli biçimde hesaplar. Örn: (2+3)*4, sqrt(16), sin(pi/2).",
            parameters={
                "type": "object",
                "properties": {"expression": {"type": "string", "description": "Hesaplanacak ifade"}},
                "required": ["expression"],
            },
            handler=_calculator,
            risk=RiskLevel.SAFE,
            category="compute",
        ),
        Tool(
            name="current_time",
            description="Şu anki tarih/saati verir (varsayılan UTC, TR için 'TR').",
            parameters={
                "type": "object",
                "properties": {"tz": {"type": "string", "description": "Saat dilimi, örn 'TR' veya 'UTC'"}},
                "required": [],
            },
            handler=_current_time,
            risk=RiskLevel.SAFE,
            category="utility",
        ),
        Tool(
            name="web_search",
            description="İnternette güncel bilgi arar ve başlık/özet/kaynak listesi döndürür.",
            parameters={
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Arama sorgusu"},
                    "max_results": {"type": "integer", "description": "Sonuç sayısı (1-8)"},
                },
                "required": ["query"],
            },
            handler=_web_search,
            risk=RiskLevel.SAFE,
            category="research",
        ),
        Tool(
            name="web_fetch",
            description="Herkese açık bir web sayfasının metnini getirir. Örn: https://example.com",
            parameters={
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "Herkese açık http/https URL"},
                    "max_chars": {"type": "integer", "description": "Maksimum karakter"},
                },
                "required": ["url"],
            },
            handler=_web_fetch,
            risk=RiskLevel.SAFE,
            category="research",
        ),
        Tool(
            name="python_exec",
            description="Python kodunu izole sandbox'ta çalıştırır ve çıktısını verir. Hesaplama/veri işleme için kullan.",
            parameters={
                "type": "object",
                "properties": {"code": {"type": "string", "description": "Çalıştırılacak Python kodu"}},
                "required": ["code"],
            },
            handler=_python_exec,
            risk=RiskLevel.CONFIRM,
            category="compute",
        ),
    ]
