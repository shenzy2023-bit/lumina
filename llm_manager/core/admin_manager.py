import os
import logging
import secrets
from typing import Dict, Any
from llm_manager.core.session_manager import SessionManager
from llm_manager.core.model_registry import ModelRegistry

logger = logging.getLogger(__name__)

class AdminManager:
    """Yönetici arayüzü (Admin Panel) işlemleri için ana yönetim modülü."""
    
    def __init__(self, session_manager: SessionManager, model_registry: ModelRegistry):
        self.session_manager = session_manager
        self.model_registry = model_registry
        # Güvenlik için default bir admin key
        self.admin_key = os.getenv("ADMIN_SECRET_KEY", "").strip()
        
    def authenticate(self, key: str) -> bool:
        """İstemciden gelen X-Admin-Key başlığını doğrular."""
        if not key or not self.admin_key:
            return False
        return secrets.compare_digest(key, self.admin_key)
        
    def get_metrics(self) -> Dict[str, Any]:
        """Sistem metriklerini (oturum sayıları, model türleri vb.) getirir."""
        metrics = {
            "total_models_loaded": len(self.model_registry.models),
            "cloud_models": sum(1 for m in self.model_registry.models.values() if m.get("type") == "cloud"),
            "local_models": sum(1 for m in self.model_registry.models.values() if m.get("type") == "local"),
            "total_sessions": 0,
            "active_users": 0
        }
        
        # Supabase üzerinden gerçek oturum sayısını çekmeye çalışalım
        if self.session_manager.client:
            try:
                response = self.session_manager.client.table("sessions").select("id", count="exact").execute()
                metrics["total_sessions"] = response.count if response.count is not None else 0
                
                users_response = self.session_manager.client.table("sessions").select("user_id").execute()
                unique_users = set(row.get("user_id") for row in users_response.data if row.get("user_id"))
                metrics["active_users"] = len(unique_users)
            except Exception as e:
                logger.warning(f"AdminManager metrikleri çekilirken hata (sessions): {e}")
                
        return metrics
