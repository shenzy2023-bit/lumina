import uuid
import time
import json
import logging
from typing import List, Dict, Any, Optional
from supabase import create_client, Client
from pydantic import BaseModel

logger = logging.getLogger(__name__)

class SessionManager:
    """Supabase-backed session manager for cloud deployment.
    
    Replaces the local SQLite sessions.db approach.
    Connects to Supabase using URL and KEY to manage sessions, runs, and analytics.
    """

    def __init__(self, supabase_url: str, supabase_key: str):
        self.supabase_url = supabase_url
        self.supabase_key = supabase_key
        try:
            self.client: Client = create_client(self.supabase_url, self.supabase_key)
            logger.info("SessionManager: Supabase bağlantısı başarılı.")
        except Exception as e:
            logger.error(f"SessionManager: Supabase bağlantı hatası: {e}")
            self.client = None

    # ── CRUD ──────────────────────────────────────────────────────────────

    def create_session(
        self,
        model_name: str,
        title: str,
        initial_user_msg: str,
        initial_assistant_msg: str,
        user_id: str = "default_user"
    ) -> str:
        if not self.client:
            return str(uuid.uuid4())
            
        session_id = str(uuid.uuid4())
        now = int(time.time())
        try:
            # Insert session
            self.client.table("sessions").insert({
                "session_id": session_id,
                "session_name": title,
                "agent_id": model_name,
                "user_id": user_id,
                "created_at": now,
                "updated_at": now
            }).execute()
            
            # Insert first run
            self.client.table("runs").insert({
                "session_id": session_id,
                "run_input": initial_user_msg,
                "content": initial_assistant_msg,
                "created_at": now
            }).execute()
            
            # Log analytics
            self.log_analytics(user_id, model_name, initial_user_msg, initial_assistant_msg)
            
            logger.debug(f"SessionManager: Oturum Supabase'e kaydedildi → {session_id}")
        except Exception as e:
            logger.error(f"SessionManager: create_session hatası: {e}")
            
        return session_id

    def add_interaction(self, session_id: str, user_message: str, assistant_response: str, user_id: str = "default_user", model_name: str = "unknown") -> bool:
        if not self.client:
            return False
            
        now = int(time.time())
        try:
            self.client.table("sessions").update({"updated_at": now}).eq("session_id", session_id).execute()
            self.client.table("runs").insert({
                "session_id": session_id,
                "run_input": user_message,
                "content": assistant_response,
                "created_at": now
            }).execute()
            
            # Log analytics
            self.log_analytics(user_id, model_name, user_message, assistant_response)
            return True
        except Exception as e:
            logger.error(f"SessionManager: add_interaction hatası: {e}")
            return False

    def rename_session(self, session_id: str, new_name: str) -> bool:
        if not self.client:
            return False
        now = int(time.time())
        try:
            res = self.client.table("sessions").update({
                "session_name": new_name,
                "updated_at": now
            }).eq("session_id", session_id).execute()
            return len(res.data) > 0
        except Exception as e:
            logger.error(f"SessionManager: rename_session hatası: {e}")
            return False

    def delete_session(self, session_id: str) -> bool:
        if not self.client:
            return False
        try:
            res = self.client.table("sessions").delete().eq("session_id", session_id).execute()
            return len(res.data) > 0
        except Exception as e:
            logger.error(f"SessionManager: delete_session hatası: {e}")
            return False

    def branch_session(self, session_id: str, run_index: int, user_id: str = "default_user") -> Optional[str]:
        session = self.get_session(session_id)
        if not session:
            return None
        runs = session.get("runs", [])
        if run_index < 0 or run_index >= len(runs):
            return None

        new_id = str(uuid.uuid4())
        now = int(time.time())
        try:
            self.client.table("sessions").insert({
                "session_id": new_id,
                "session_name": session["session_name"] + " (Branch)",
                "agent_id": session["agent_id"],
                "user_id": user_id,
                "created_at": now,
                "updated_at": now
            }).execute()
            
            runs_to_insert = []
            for run in runs[: run_index + 1]:
                runs_to_insert.append({
                    "session_id": new_id,
                    "run_input": run["run_input"],
                    "content": run["content"],
                    "created_at": run["created_at"]
                })
            
            if runs_to_insert:
                self.client.table("runs").insert(runs_to_insert).execute()
                
            return new_id
        except Exception as e:
            logger.error(f"SessionManager: branch_session hatası: {e}")
            return None

    # ── Analytics Logging (YENİ Özellik) ──────────────────────────────────
    
    def log_analytics(self, user_id: str, model_name: str, prompt: str, response: str):
        if not self.client:
            return
        now = int(time.time())
        try:
            self.client.table("analytics_logs").insert({
                "user_id": user_id,
                "model_name": model_name,
                "prompt": prompt,
                "response": response,
                "created_at": now
            }).execute()
        except Exception as e:
            logger.warning(f"Analytics logging hatası: {e}")

    # ── Queries ───────────────────────────────────────────────────────────

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        if not self.client:
            return None
        try:
            # Fetch session
            session_res = self.client.table("sessions").select("*").eq("session_id", session_id).execute()
            if not session_res.data:
                return None
            session_data = session_res.data[0]
            
            # Fetch runs
            runs_res = self.client.table("runs").select("*").eq("session_id", session_id).order("id").execute()
            
            return {
                "session_id": session_data["session_id"],
                "session_name": session_data["session_name"],
                "agent_id": session_data["agent_id"],
                "created_at": session_data["created_at"],
                "updated_at": session_data["updated_at"],
                "runs": runs_res.data,
            }
        except Exception as e:
            logger.error(f"SessionManager: get_session hatası: {e}")
            return None

    def get_sessions_by_model(self, model_name: str, user_id: str = "default_user") -> List[Dict[str, Any]]:
        if not self.client:
            return []
        try:
            res = self.client.table("sessions").select("*").eq("agent_id", model_name).eq("user_id", user_id).order("updated_at", desc=True).execute()
            result = []
            for row in res.data:
                row["runs"] = [] # Lazy load
                result.append(row)
            return result
        except Exception as e:
            logger.error(f"SessionManager: get_sessions_by_model hatası: {e}")
            return []

    def get_all_sessions(self, limit: int = 200, user_id: str = "default_user") -> List[Dict[str, Any]]:
        if not self.client:
            return []
        try:
            res = self.client.table("sessions").select("*").eq("user_id", user_id).order("updated_at", desc=True).limit(limit).execute()
            return res.data
        except Exception as e:
            logger.error(f"SessionManager: get_all_sessions hatası: {e}")
            return []
