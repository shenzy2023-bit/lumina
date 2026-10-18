"""Lumina Playwright E2E smoke + UI exploration.

Read-only against the running app: backend on :8019, frontend on :3000.
Saves screenshots to OUT_DIR and a JSON summary.
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error

from playwright.sync_api import sync_playwright

FRONTEND = os.environ.get("LUMINA_FRONTEND", "http://127.0.0.1:3000")
BACKEND = os.environ.get("LUMINA_BACKEND", "http://127.0.0.1:8019")
OUT_DIR = os.environ.get("LUMINA_OUT", "/tmp/opencode/lumina-e2e")
CHAT_MODEL = os.environ.get("LUMINA_CHAT_MODEL", "ollama/llama3.2:3b")
os.makedirs(OUT_DIR, exist_ok=True)

RESULTS = []
CONSOLE = []


def record(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    RESULTS.append({"name": name, "status": status, "detail": str(detail)[:600]})
    print(f"[{status}] {name} :: {str(detail)[:300]}")


def http_json(url, method="GET", body=None, headers=None, timeout=30):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, json.loads(r.read().decode())


# ---------------------------------------------------------------------------
# API smoke (direct backend + through frontend proxy)
# ---------------------------------------------------------------------------
def api_smoke():
    endpoints = [
        ("/", None),
        ("/health", None),
        ("/api/health", None),
        ("/api/models", None),
        ("/api/system/stats", None),
        ("/api/rag/status", None),
        ("/api/personas", None),
        ("/api/model/status", None),
    ]
    for path, _ in endpoints:
        try:
            status, data = http_json(BACKEND + path)
            record(f"backend GET {path}", status == 200, f"HTTP {status}")
        except Exception as e:
            record(f"backend GET {path}", False, repr(e))

    # guest sessions should return an empty page, not crash
    try:
        status, data = http_json(BACKEND + "/api/sessions")
        record("backend GET /api/sessions (guest)", status == 200, f"HTTP {status} keys={list(data)[:5]}")
    except Exception as e:
        record("backend GET /api/sessions (guest)", False, repr(e))

    # admin guard must reject missing key
    try:
        http_json(BACKEND + "/api/admin/metrics")
        record("admin guard without key -> 401", False, "unexpectedly succeeded")
    except urllib.error.HTTPError as e:
        record("admin guard without key -> 401", e.code == 401, f"HTTP {e.code}")
    except Exception as e:
        record("admin guard without key -> 401", False, repr(e))

    # proxy reachability
    try:
        status, data = http_json(FRONTEND + "/api/health")
        record("frontend proxy /api/health", status == 200 and data.get("status") == "ok", f"HTTP {status} {data.get('status')}")
    except Exception as e:
        record("frontend proxy /api/health", False, repr(e))

    try:
        status, data = http_json(FRONTEND + "/api/models")
        n = len(data.get("models", []))
        record("frontend proxy /api/models", status == 200 and n > 0, f"HTTP {status} models={n}")
    except Exception as e:
        record("frontend proxy /api/models", False, repr(e))

    # Luminauto agent surface
    for path in ("/api/agent/tools", "/api/agent/settings"):
        try:
            status, data = http_json(BACKEND + path)
            record(f"backend GET {path}", status == 200, f"HTTP {status}")
        except Exception as e:
            record(f"backend GET {path}", False, repr(e))

    try:
        status, data = http_json(BACKEND + "/api/agent/tools")
        tools = data.get("tools", [])
        names = {t.get("name") for t in tools}
        ok = status == 200 and {"calculator", "current_time", "web_search", "python_exec"} <= names
        record("agent tool registry exposes MVP tools", ok, f"tools={sorted(names)}")
    except Exception as e:
        record("agent tool registry exposes MVP tools", False, repr(e))

    try:
        status, data = http_json(FRONTEND + "/api/agent/tools")
        record("frontend proxy /api/agent/tools", status == 200, f"HTTP {status}")
    except Exception as e:
        record("frontend proxy /api/agent/tools", False, repr(e))

    try:
        status, data = http_json(BACKEND + "/api/agent/runs")
        record("backend GET /api/agent/runs", status == 200 and "runs" in data, f"HTTP {status}")
    except Exception as e:
        record("backend GET /api/agent/runs", False, repr(e))

    try:
        status, data = http_json(BACKEND + "/api/agent/runs/nonexistent-xyz/cancel", method="POST", body={})
        record("agent cancel endpoint", status == 200 and data.get("cancelled") is True, f"HTTP {status}")
    except Exception as e:
        record("agent cancel endpoint", False, repr(e))


# ---------------------------------------------------------------------------
# Streaming chat via Ollama (exercises SSE contract end-to-end)
# ---------------------------------------------------------------------------
def chat_stream_smoke():
    payload = {
        "model_name": CHAT_MODEL,
        "messages": [{"role": "user", "content": "Tek kelimeyle merhaba de."}],
        "stream": True,
    }
    req = urllib.request.Request(BACKEND + "/api/chat/stream", data=json.dumps(payload).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    chunks, done, session_id, err = 0, False, None, None
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            for raw in r:
                line = raw.decode("utf-8", "ignore").strip()
                if not line.startswith("data:"):
                    continue
                try:
                    obj = json.loads(line[5:].strip())
                except Exception:
                    continue
                if obj.get("error"):
                    err = obj["error"]
                if obj.get("chunk"):
                    chunks += 1
                if obj.get("done"):
                    done = True
                    session_id = obj.get("session_id")
    except Exception as e:
        err = repr(e)
    elapsed = round(time.time() - t0, 1)
    record(
        f"SSE /api/chat/stream ({CHAT_MODEL})",
        done and chunks > 0 and not err,
        f"chunks={chunks} done={done} session={session_id} err={err} {elapsed}s",
    )


# ---------------------------------------------------------------------------
# Luminauto autonomous agent run via Ollama (SSE v2 event contract)
# ---------------------------------------------------------------------------
def agent_stream_smoke():
    payload = {
        "model_name": CHAT_MODEL,
        "goal": "17 * 23 kac eder? Hesap makinesi aracini kullan.",
        "messages": [{"role": "user", "content": "17 * 23 kac eder? Hesap makinesi aracini kullan."}],
        "max_steps": 3,
        "auto_approve": True,
    }
    req = urllib.request.Request(BACKEND + "/api/agent/run/stream", data=json.dumps(payload).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    events, started, finished, err, run_status = [], False, False, None, None
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            for raw in r:
                line = raw.decode("utf-8", "ignore").strip()
                if not line.startswith("data:"):
                    continue
                try:
                    obj = json.loads(line[5:].strip())
                except Exception:
                    continue
                etype = obj.get("type")
                if etype:
                    events.append(etype)
                if etype == "run_started":
                    started = True
                if etype == "error":
                    err = obj.get("message")
                if etype == "run_finished":
                    finished = True
                    run_status = obj.get("status")
    except Exception as e:
        err = repr(e)
    elapsed = round(time.time() - t0, 1)
    saw_tool = any(e in ("tool_call_started", "tool_call_finished") for e in events)
    record(
        f"SSE /api/agent/run/stream ({CHAT_MODEL})",
        started and finished and bool(run_status) and not err,
        f"events={sorted(set(events))} status={run_status} tool={saw_tool} err={err} {elapsed}s",
    )


# ---------------------------------------------------------------------------
# UI exploration
# ---------------------------------------------------------------------------
def ui_tests(pw):
    browser = pw.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()

    def on_console(msg):
        if msg.type in ("error", "warning"):
            CONSOLE.append({"type": msg.type, "text": msg.text[:300], "url": page.url})

    def on_pageerror(exc):
        CONSOLE.append({"type": "pageerror", "text": str(exc)[:300], "url": page.url})

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)

    # 1. Home should redirect unauthenticated visitors to /login
    try:
        page.goto(FRONTEND + "/", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_url("**/login", timeout=15000)
        record("home redirects to /login", page.url.endswith("/login"), page.url)
    except Exception as e:
        record("home redirects to /login", False, f"{repr(e)} url={page.url}")

    page.wait_for_load_state("networkidle", timeout=15000)
    page.screenshot(path=f"{OUT_DIR}/01-login-desktop.png", full_page=True)

    # 2. Login page content
    try:
        heading = page.get_by_role("heading", name="Çalışma alanınıza giriş yapın")
        record("login heading visible", heading.is_visible(), "heading found")
    except Exception as e:
        record("login heading visible", False, repr(e))

    try:
        email = page.locator("#login-email")
        pwd = page.locator("#login-password")
        record("login email+password inputs", email.is_visible() and pwd.is_visible(), "inputs visible")
    except Exception as e:
        record("login email+password inputs", False, repr(e))

    try:
        login_btn = page.get_by_role("button", name="Giriş Yap")
        signup_btn = page.get_by_role("button", name="Kayıt Ol")
        record("login buttons present", login_btn.is_visible() and signup_btn.is_visible(), "buttons visible")
    except Exception as e:
        record("login buttons present", False, repr(e))

    # 3. Password show/hide toggle
    try:
        page.fill("#login-password", "gizliSifre123")
        before = page.get_attribute("#login-password", "type")
        page.get_by_role("button", name="Şifreyi göster").click()
        after = page.get_attribute("#login-password", "type")
        record("password toggle switches type", before == "password" and after == "text", f"{before} -> {after}")
    except Exception as e:
        record("password toggle switches type", False, repr(e))

    # 4. Invalid credentials -> error alert (calls cloud Supabase)
    try:
        page.fill("#login-email", "e2e-invalid-user@example.com")
        page.fill("#login-password", "wrong-password-123")
        page.get_by_role("button", name="Giriş Yap").click()
        alert = page.locator("[role=alert]")
        alert.wait_for(state="visible", timeout=20000)
        record("invalid login shows error alert", True, alert.inner_text().strip()[:160])
    except Exception as e:
        record("invalid login shows error alert", False, f"{repr(e)}")
    page.screenshot(path=f"{OUT_DIR}/02-login-error.png", full_page=True)

    # 5. Mobile viewport screenshot
    try:
        m = browser.new_context(viewport={"width": 390, "height": 844}).new_page()
        m.goto(FRONTEND + "/login", wait_until="networkidle", timeout=30000)
        m.screenshot(path=f"{OUT_DIR}/03-login-mobile.png", full_page=True)
        record("mobile login renders", m.get_by_role("heading", name="Çalışma alanınıza giriş yapın").is_visible(), "390x844")
        m.close()
    except Exception as e:
        record("mobile login renders", False, repr(e))

    # 6. Admin page (no key)
    try:
        a = ctx.new_page()
        a.goto(FRONTEND + "/admin", wait_until="networkidle", timeout=30000)
        a.screenshot(path=f"{OUT_DIR}/04-admin.png", full_page=True)
        has_input = a.locator("#admin-key").is_visible()
        has_heading = a.get_by_text("Yönetici doğrulaması").is_visible()
        record("admin key gate renders", has_input and has_heading, "admin-key input + heading")
        a.close()
    except Exception as e:
        record("admin key gate renders", False, repr(e))

    # 7. Share page with invalid id -> error state
    try:
        s = ctx.new_page()
        s.goto(FRONTEND + "/share/invalid-id-e2e-123", wait_until="networkidle", timeout=30000)
        s.screenshot(path=f"{OUT_DIR}/05-share-invalid.png", full_page=True)
        text = s.inner_text("body")
        record("share invalid id shows fallback", ("bulunamadı" in text) or ("Yükleniyor" in text), text.strip()[:120])
        s.close()
    except Exception as e:
        record("share invalid id shows fallback", False, repr(e))

    browser.close()


def main():
    api_smoke()
    chat_stream_smoke()
    agent_stream_smoke()
    with sync_playwright() as pw:
        ui_tests(pw)

    summary = {
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "frontend": FRONTEND,
        "backend": BACKEND,
        "chat_model": CHAT_MODEL,
        "passed": sum(1 for r in RESULTS if r["status"] == "PASS"),
        "failed": sum(1 for r in RESULTS if r["status"] == "FAIL"),
        "results": RESULTS,
        "console_findings": CONSOLE,
    }
    with open(f"{OUT_DIR}/results.json", "w") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
    print(f"\n=== {summary['passed']} passed / {summary['failed']} failed ===")
    print(f"console findings: {len(CONSOLE)}")
    for c in CONSOLE[:15]:
        print(f"  [{c['type']}] {c['text']}")
    return 1 if summary["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
