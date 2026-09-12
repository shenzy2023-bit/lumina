"""User-scoped, model-scoped session persistence backed by Supabase."""
import logging
import os
import time
import uuid
import base64
import json
from typing import Any, Dict, List, Optional

from supabase import Client, create_client

logger = logging.getLogger(__name__)


class SessionManager:
    def __init__(self, supabase_url: str, supabase_key: str):
        self.supabase_url = supabase_url
        self.supabase_key = supabase_key
        try:
            self.client: Client | None = create_client(supabase_url, supabase_key)
        except Exception as exc:
            logger.error("SessionManager başlatılamadı: %s", exc)
            self.client = None

    def user_id_from_token(self, access_token: str | None) -> str | None:
        if not access_token:
            return None
        # Fast path: decode user_id (sub) directly from JWT payload without remote HTTP latency
        try:
            parts = access_token.split(".")
            if len(parts) == 3:
                payload_b64 = parts[1]
                payload_b64 += "=" * ((4 - len(payload_b64) % 4) % 4)
                payload = json.loads(base64.urlsafe_b64decode(payload_b64.encode()).decode("utf-8"))
                exp = payload.get("exp")
                if exp and time.time() > exp:
                    logger.warning("Oturum tokenının süresi dolmuş.")
                    return None
                sub = payload.get("sub")
                if sub:
                    return str(sub)
        except Exception as exc:
            logger.debug("Yerel JWT decode başarısız, Supabase fallback deneniyor: %s", exc)

        if not self.client:
            return None
        try:
            user = self.client.auth.get_user(access_token).user
            return str(user.id) if user else None
        except Exception as exc:
            logger.warning("Oturum tokenı doğrulanamadı: %s", exc)
            return None

    def _client_for(self, access_token: str | None) -> Client | None:
        if not self.client:
            return None
        if not access_token:
            return self.client
        try:
            scoped = create_client(self.supabase_url, self.supabase_key)
            scoped.postgrest.auth(access_token)
            return scoped
        except Exception as exc:
            logger.error("Kullanıcıya özel Supabase istemcisi oluşturulamadı: %s", exc)
            return self.client

    def create_session(self, model_name: str, title: str, initial_user_msg: str, initial_assistant_msg: str, user_id: str, access_token: str | None) -> Optional[str]:
        client = self._client_for(access_token)
        if not client:
            return None
        session_id = str(uuid.uuid4())
        now = int(time.time())
        try:
            client.table("sessions").insert({
                "session_id": session_id, "session_name": title, "agent_id": model_name,
                "user_id": user_id, "created_at": now, "updated_at": now,
            }).execute()
            client.table("runs").insert({
                "session_id": session_id, "run_input": initial_user_msg,
                "content": initial_assistant_msg, "created_at": now,
            }).execute()
            self.log_analytics(user_id, model_name, initial_user_msg, initial_assistant_msg, access_token)
            return session_id
        except Exception as exc:
            logger.error("Oturum oluşturulamadı: %s", exc)
            return None

    def add_interaction(self, session_id: str, user_message: str, assistant_response: str, user_id: str, model_name: str, access_token: str | None) -> bool:
        client = self._client_for(access_token)
        if not client:
            return False
        try:
            now = int(time.time())
            updated = client.table("sessions").update({"updated_at": now}).eq("session_id", session_id).eq("user_id", user_id).eq("agent_id", model_name).execute()
            if not updated.data:
                return False
            client.table("runs").insert({"session_id": session_id, "run_input": user_message, "content": assistant_response, "created_at": now}).execute()
            self.log_analytics(user_id, model_name, user_message, assistant_response, access_token)
            return True
        except Exception as exc:
            logger.error("Oturum mesajı kaydedilemedi: %s", exc)
            return False

    def log_analytics(self, user_id: str, model_name: str, prompt: str, response: str, access_token: str | None) -> None:
        client = self._client_for(access_token)
        if not client:
            return
        try:
            client.table("analytics_logs").insert({"user_id": user_id, "model_name": model_name, "prompt": prompt, "response": response, "created_at": int(time.time())}).execute()
        except Exception as exc:
            logger.warning("Analitik kaydı yazılamadı: %s", exc)

    def get_session(self, session_id: str, user_id: str, access_token: str | None) -> Optional[Dict[str, Any]]:
        client = self._client_for(access_token)
        if not client:
            return None
        try:
            session = client.table("sessions").select("*").eq("session_id", session_id).eq("user_id", user_id).execute().data
            if not session:
                return None
            runs = client.table("runs").select("*").eq("session_id", session_id).order("id").execute().data
            return {**session[0], "runs": runs}
        except Exception as exc:
            logger.error("Oturum okunamadı: %s", exc)
            return None

    def get_sessions_by_model(self, model_name: str, user_id: str, access_token: str | None) -> List[Dict[str, Any]]:
        client = self._client_for(access_token)
        if not client:
            return []
        try:
            query = client.table("sessions").select("*").eq("user_id", user_id).order("updated_at", desc=True)
            # Empty model_name means "all sessions for this user" — used by the
            # mobile app so every session shows after login regardless of agent.
            if model_name:
                query = query.eq("agent_id", model_name)
            rows = query.execute().data
            return [{**row, "runs": []} for row in rows]
        except Exception as exc:
            logger.error("Model oturumları okunamadı: %s", exc)
            return []

    def rename_session(self, session_id: str, new_name: str, user_id: str, access_token: str | None) -> bool:
        client = self._client_for(access_token)
        if not client:
            return False
        try:
            result = client.table("sessions").update({"session_name": new_name, "updated_at": int(time.time())}).eq("session_id", session_id).eq("user_id", user_id).execute()
            return bool(result.data)
        except Exception as exc:
            logger.error("Oturum yeniden adlandırılamadı: %s", exc)
            return False

    def delete_session(self, session_id: str, user_id: str, access_token: str | None) -> bool:
        client = self._client_for(access_token)
        if not client:
            return False
        try:
            result = client.table("sessions").delete().eq("session_id", session_id).eq("user_id", user_id).execute()
            return bool(result.data)
        except Exception as exc:
            logger.error("Oturum silinemedi: %s", exc)
            return False

    def branch_session(self, session_id: str, run_index: int, user_id: str, access_token: str | None) -> Optional[str]:
        session = self.get_session(session_id, user_id, access_token)
        client = self._client_for(access_token)
        if not session or not client or run_index < 0 or run_index >= len(session["runs"]):
            return None
        new_id, now = str(uuid.uuid4()), int(time.time())
        try:
            client.table("sessions").insert({"session_id": new_id, "session_name": f"{session['session_name']} (Branch)", "agent_id": session["agent_id"], "user_id": user_id, "created_at": now, "updated_at": now}).execute()
            client.table("runs").insert([{**{key: run[key] for key in ("run_input", "content", "created_at")}, "session_id": new_id} for run in session["runs"][:run_index + 1]]).execute()
            return new_id
        except Exception as exc:
            logger.error("Oturum dallandırılamadı: %s", exc)
            return None

    def _get_shared_links_path(self):
        import os
        base_dir = os.path.dirname(os.path.abspath(__file__))
        # Serverless (Vercel) cwd read-only → use /tmp; share links are ephemeral.
        if not os.access(base_dir, os.W_OK):
            return os.path.join("/tmp", "public_links.json")
        return os.path.join(base_dir, "public_links.json")

    def _load_shared_links(self):
        import json
        path = self._get_shared_links_path()
        if not os.path.exists(path):
            return {}
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}

    def _save_shared_links(self, data):
        import json
        path = self._get_shared_links_path()
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    def share_session(self, session_id: str, user_id: str, access_token: str | None) -> Optional[str]:
        session = self.get_session(session_id, user_id, access_token)
        if not session:
            return None

        client = self._client_for(access_token)
        if client:
            try:
                existing = (
                    client.table("shared_sessions")
                    .select("public_id")
                    .eq("session_id", session_id)
                    .execute()
                    .data
                )
                if existing and len(existing) > 0:
                    return existing[0]["public_id"]

                public_id = str(uuid.uuid4())
                client.table("shared_sessions").insert({
                    "public_id": public_id,
                    "session_id": session_id,
                    "user_id": user_id,
                    "created_at": int(time.time()),
                }).execute()
                return public_id
            except Exception as exc:
                logger.debug("Veritabanı paylaşılan link yazma başarısız, yerel fallback: %s", exc)

        links = self._load_shared_links()
        for pub_id, info in links.items():
            if info.get("session_id") == session_id:
                return pub_id

        public_id = str(uuid.uuid4())
        links[public_id] = {
            "session_id": session_id,
            "user_id": user_id,
            "created_at": int(time.time()),
        }
        self._save_shared_links(links)
        return public_id

    def get_shared_session(self, public_id: str) -> Optional[Dict[str, Any]]:
        _ttl_raw = os.getenv("SHARED_LINK_TTL_SECONDS", "604800").strip()
        try:
            _ttl = int(_ttl_raw)
        except (TypeError, ValueError):
            _ttl = 604800

        client = self._client_for(None) or self.client
        if client:
            try:
                rec = (
                    client.table("shared_sessions")
                    .select("*")
                    .eq("public_id", public_id)
                    .execute()
                    .data
                )
                if rec and len(rec) > 0:
                    info = rec[0]
                    if int(time.time()) - int(info.get("created_at", 0)) > _ttl:
                        return None
                    session_id = info["session_id"]
                    sess = client.table("sessions").select("*").eq("session_id", session_id).execute().data
                    if sess and len(sess) > 0:
                        runs = client.table("runs").select("*").eq("session_id", session_id).order("id").execute().data
                        return {**sess[0], "runs": runs}
            except Exception as exc:
                logger.debug("Veritabanı paylaşılan link okuma hatası, yerel fallback: %s", exc)

        links = self._load_shared_links()
        info = links.get(public_id)
        if info and int(time.time()) - int(info.get("created_at", 0)) > _ttl:
            links.pop(public_id, None)
            self._save_shared_links(links)
            return None
        if not info:
            return None

        session_id = info["session_id"]
        if client:
            try:
                sess = client.table("sessions").select("*").eq("session_id", session_id).execute().data
                if sess and len(sess) > 0:
                    runs = client.table("runs").select("*").eq("session_id", session_id).order("id").execute().data
                    return {**sess[0], "runs": runs}
            except Exception as exc:
                logger.error("Paylaşılan oturum okunamadı: %s", exc)

        return {"session_id": session_id, "session_name": "Paylaşılan Sohbet", "runs": []}
