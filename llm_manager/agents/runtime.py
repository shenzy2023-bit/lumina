"""Luminauto autonomous agent runtime.

A provider-agnostic plan/act/observe loop. The model is instructed to emit a
single JSON tool call to act, and plain prose to finish. This ReAct-style
protocol works uniformly across Gemini/Anthropic/Groq/OpenRouter/Ollama without
depending on each provider's native function-calling support.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections import OrderedDict
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

from llm_manager.agents.approvals import ApprovalBroker, get_approval_broker
from llm_manager.agents.events import ev
from llm_manager.agents.prompts import build_agent_system_prompt
from llm_manager.agents.repository import AgentRunRepository, InMemoryRunRepository, RunStore
from llm_manager.agents.settings import AgentSettingsStore
from llm_manager.agents.tools.base import RiskLevel
from llm_manager.agents.tools.registry import ToolRegistry, default_registry

logger = logging.getLogger(__name__)


# ─── tool-call parsing ────────────────────────────────────────────────────────
def _iter_json_objects(text: str):
    """Yield every top-level balanced ``{...}`` JSON object found in ``text``."""
    if not text:
        return
    index = 0
    length = len(text)
    while index < length:
        if text[index] != "{":
            index += 1
            continue
        depth = 0
        in_string = False
        escaped = False
        for cursor in range(index, length):
            char = text[cursor]
            if in_string:
                if escaped:
                    escaped = False
                elif char == "\\":
                    escaped = True
                elif char == '"':
                    in_string = False
            else:
                if char == '"':
                    in_string = True
                elif char == "{":
                    depth += 1
                elif char == "}":
                    depth -= 1
                    if depth == 0:
                        candidate = text[index : cursor + 1]
                        try:
                            yield json.loads(candidate)
                        except Exception:
                            pass
                        index = cursor
                        break
        index += 1


def parse_tool_call(text: str) -> Optional[Tuple[str, Dict[str, Any], str]]:
    """Return ``(tool_name, args, thought)`` if the model asked for a tool."""
    for obj in _iter_json_objects(text or ""):
        if isinstance(obj, dict) and isinstance(obj.get("tool"), str):
            args = obj.get("args")
            if not isinstance(args, dict):
                args = {}
            thought = obj.get("thought", "")
            return obj["tool"], args, str(thought or "")
    return None


def _preview(value: Any, limit: int = 400) -> str:
    try:
        text = json.dumps(value, ensure_ascii=False)
    except Exception:
        text = str(value)
    return text[:limit]



# ─── runtime ──────────────────────────────────────────────────────────────────
class AgentRuntime:
    def __init__(
        self,
        router: Any,
        registry: Optional[ToolRegistry] = None,
        settings_store: Optional[AgentSettingsStore] = None,
        run_store: Optional[Any] = None,
        repository: Optional[AgentRunRepository] = None,
        approvals: Optional[ApprovalBroker] = None,
    ) -> None:
        self.router = router
        self.registry = registry or default_registry()
        self.settings_store = settings_store or AgentSettingsStore.get_instance()
        self.approvals = approvals or get_approval_broker()
        if repository is not None:
            self.repository = repository
        elif run_store is not None:
            if isinstance(run_store, RunStore):
                self.repository = InMemoryRunRepository(run_store)
            else:
                self.repository = run_store
        else:
            self.repository = InMemoryRunRepository()
        # backwards-compatible alias for existing callers
        self.run_store = self.repository

    async def _generate(self, messages: List[Dict[str, Any]], model_name: str, temperature: float) -> str:
        return await asyncio.to_thread(
            self.router.generate,
            messages,
            model_name,
            1500,
            temperature=temperature,
        )

    async def run_stream(
        self,
        *,
        messages: List[Dict[str, Any]],
        goal: str,
        model_name: str,
        user_id: str = "default_user",
        max_steps: Optional[int] = None,
        temperature: Optional[float] = None,
        system_prompt: Optional[str] = None,
        session_id: Optional[str] = None,
        access_token: Optional[str] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        run_id = f"run_{uuid.uuid4().hex[:12]}"
        settings = self.settings_store.get(user_id)
        resolved_steps = max_steps or settings.get("max_steps", 12)
        resolved_temp = temperature if temperature is not None else settings.get("temperature", 0.4)
        auto_approve = bool(settings.get("auto_approve", True))
        disabled = set(settings.get("disabled_tools", []))

        run: Dict[str, Any] = {
            "id": run_id,
            "user_id": user_id,
            "goal": goal[:500],
            "model": model_name,
            "status": "running",
            "steps": [],
            "tool_calls": [],
            "answer": "",
            "started_at": time.time(),
            "ended_at": None,
        }
        self.repository.add(run, access_token=access_token)

        yield ev(
            "run_started",
            run_id=run_id,
            model=model_name,
            goal=goal[:200],
            max_steps=resolved_steps,
            auto_approve=auto_approve,
            tools=self.registry.names(),
        )

        convo: List[Dict[str, Any]] = []
        if system_prompt:
            convo.append({"role": "system", "content": system_prompt})
        convo.append({"role": "system", "content": build_agent_system_prompt(self.registry.catalog_prompt())})
        for message in messages or []:
            role = message.get("role")
            if role in {"user", "assistant", "system"}:
                convo.append({"role": role, "content": message.get("content", "")})
        if goal and not any(m.get("role") == "user" for m in convo):
            convo.append({"role": "user", "content": goal})

        steps: List[Dict[str, Any]] = []
        tool_calls: List[Dict[str, Any]] = []
        seen_signatures: set[Tuple[str, str]] = set()
        answer = ""
        run_status = "completed"

        try:
            for step in range(1, resolved_steps + 1):
                if self.approvals.is_cancelled(run_id):
                    run_status = "cancelled"
                    yield ev("run_cancelled", run_id=run_id)
                    break

                yield ev("status", status=f"🧠 Luminauto düşünüyor (adım {step}/{resolved_steps})...", done=False)
                yield ev("step_started", run_id=run_id, step=step, title=f"Adım {step}")

                try:
                    raw = await self._generate(convo, model_name, resolved_temp)
                except Exception as exc:
                    run_status = "error"
                    logger.error("Luminauto model hatası: %s", exc)
                    yield ev("error", run_id=run_id, message=f"Model hatası: {exc}", recoverable=False)
                    break

                call = parse_tool_call(raw)
                if call is None:
                    answer = (raw or "").strip()
                    steps.append({"idx": step, "title": f"Adım {step}", "status": "final"})
                    yield ev("step_finished", run_id=run_id, step=step, status="final")
                    break

                name, args, thought = call
                call_id = f"call_{uuid.uuid4().hex[:10]}"
                steps.append({"idx": step, "title": name, "status": "tool"})
                yield ev("step_finished", run_id=run_id, step=step, status="tool", tool=name)
                yield ev(
                    "tool_call_started",
                    run_id=run_id,
                    step=step,
                    call_id=call_id,
                    tool=name,
                    args=_preview(args),
                    thought=thought[:300],
                )

                tool = self.registry.get(name)
                call_status = "ok"
                signature = (name, _preview(args, 1000))
                if tool is None:
                    call_status = "error"
                    observation = f"Bilinmeyen araç: {name}. Mevcut araçlar: {', '.join(self.registry.names())}"
                elif name in disabled:
                    call_status = "denied"
                    observation = f"'{name}' aracı kullanıcı ayarlarında devre dışı."
                elif tool.risk == RiskLevel.CONFIRM and not auto_approve:
                    yield ev(
                        "approval_requested",
                        run_id=run_id,
                        step=step,
                        call_id=call_id,
                        tool=name,
                        args=_preview(args),
                        thought=thought[:300],
                    )
                    approved = await self.approvals.wait(
                        run_id,
                        call_id,
                        timeout=float(settings.get("approval_timeout", 300)),
                    )
                    if approved is None:
                        call_status = "expired"
                        observation = f"'{name}' aracı için onay zaman aşımına uğradı."
                    elif not approved:
                        call_status = "denied"
                        observation = f"Kullanıcı '{name}' aracını reddetti."
                    else:
                        seen_signatures.add(signature)
                        result = await tool.run(args)
                        observation = result.text
                        call_status = "ok" if result.ok else "error"
                elif signature in seen_signatures:
                    call_status = "duplicate"
                    observation = (
                        f"'{name}' aracını bu argümanlarla zaten çağırdın. Aynı çağrıyı tekrarlama; "
                        "elindeki sonuçları kullanarak nihai yanıtı yaz."
                    )
                else:
                    seen_signatures.add(signature)
                    result = await tool.run(args)
                    observation = result.text
                    call_status = "ok" if result.ok else "error"

                tool_calls.append(
                    {
                        "id": call_id,
                        "step": step,
                        "tool": name,
                        "args": args,
                        "status": call_status,
                        "result": observation[:4000],
                    }
                )
                yield ev(
                    "tool_call_finished",
                    run_id=run_id,
                    step=step,
                    call_id=call_id,
                    tool=name,
                    status=call_status,
                    result=observation[:4000],
                )

                convo.append({"role": "assistant", "content": raw})
                reminder = (
                    "\n\nGörevi tamamlamak için yeterli bilgiye sahipsen ŞİMDİ nihai yanıtı JSON kullanmadan yaz. "
                    "Daha fazla bilgi gerekiyorsa farklı bir araç çağır."
                )
                if step >= resolved_steps - 1:
                    reminder = "\n\nAdım bütçesi doluyor. ŞİMDİ elindeki tüm sonuçlarla nihai yanıtı JSON kullanmadan yaz."
                convo.append(
                    {"role": "user", "content": f"[ARAÇ SONUCU: {name}]\n{observation}{reminder}"}
                )
            else:
                yield ev("status", status="⏳ Adım bütçesi doldu, nihai yanıt üretiliyor...", done=False)
                convo.append(
                    {
                        "role": "user",
                        "content": "Adım bütçesi doldu. Elindeki tüm bilgilere dayanarak nihai, eksiksiz yanıtı JSON kullanmadan yaz.",
                    }
                )
                try:
                    answer = (await self._generate(convo, model_name, resolved_temp)).strip()
                except Exception as exc:
                    run_status = "error"
                    yield ev("error", run_id=run_id, message=f"Model hatası: {exc}", recoverable=False)
        except Exception as exc:  # pragma: no cover - defensive
            run_status = "error"
            logger.exception("Luminauto çalışma hatası")
            yield ev("error", run_id=run_id, message=str(exc), recoverable=False)

        if answer:
            yield ev("status", status="✍️ Yanıt yazılıyor...", done=False)
            words = answer.split(" ")
            for index in range(0, len(words), 3):
                piece = " ".join(words[index : index + 3]) + " "
                yield ev("token", run_id=run_id, text=piece)
                await asyncio.sleep(0.01)

        self.repository.update(
            run_id,
            {
                "status": run_status,
                "steps": steps,
                "tool_calls": tool_calls,
                "answer": answer,
                "ended_at": time.time(),
            },
            access_token=access_token,
        )

        yield ev(
            "run_finished",
            run_id=run_id,
            done=True,
            chunk="",
            answer=answer,
            status=run_status,
            model=model_name,
            session_id=session_id,
            steps=steps,
            tool_calls=tool_calls,
            sources=[],
        )
