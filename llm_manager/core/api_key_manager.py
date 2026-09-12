import time
import logging
import threading
from typing import Dict, List, Optional
from contextlib import contextmanager

logger = logging.getLogger(__name__)

class ApiKeyManager:
    """
    Manages API keys for multiple providers (gemini, groq, openrouter).
    Ensures keys that are in-use or rate-limited are skipped.
    """
    _instance = None
    _lock = threading.Lock()

    def __init__(self):
        # provider -> list of key dicts: {"key": str, "in_use": bool, "cooldown_until": float}
        self.pools: Dict[str, List[Dict]] = {}
        self.pool_lock = threading.Lock()

    @classmethod
    def get_instance(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = cls()
            return cls._instance

    def initialize_provider(self, provider: str, keys: List[str]):
        """Load keys for a provider into the pool."""
        with self.pool_lock:
            if provider not in self.pools:
                self.pools[provider] = []
            
            # Add only new keys
            existing_keys = {k["key"] for k in self.pools[provider]}
            for key in keys:
                if key and key not in existing_keys:
                    self.pools[provider].append({
                        "key": key,
                        "in_use": False,
                        "cooldown_until": 0.0
                    })
            logger.info(f"{provider.capitalize()} için {len(self.pools[provider])} adet API anahtarı havuza eklendi.")

    def get_available_key(self, provider: str) -> Optional[str]:
        """Returns the first available (not in-use, not cooled down) key."""
        with self.pool_lock:
            if provider not in self.pools or not self.pools[provider]:
                return None
            
            current_time = time.time()
            for key_obj in self.pools[provider]:
                if not key_obj["in_use"] and current_time >= key_obj["cooldown_until"]:
                    return key_obj["key"]
            
            # If all are in use or on cooldown, fallback to the one with the lowest cooldown
            # (or just pick random to avoid total failure, hoping it recovered)
            logger.warning(f"Uyarı: {provider} için tüm anahtarlar meşgul veya kotası dolmuş. Rastgele bir anahtar deneniyor.")
            import random
            return random.choice(self.pools[provider])["key"]

    def mark_key_in_use(self, provider: str, key: str, in_use: bool):
        """Mark a key as currently processing a request or free it."""
        with self.pool_lock:
            if provider in self.pools:
                for key_obj in self.pools[provider]:
                    if key_obj["key"] == key:
                        key_obj["in_use"] = in_use
                        break

    def set_key_cooldown(self, provider: str, key: str, cooldown_seconds: int = 60):
        """Mark a key as rate-limited, locking it out for X seconds."""
        with self.pool_lock:
            if provider in self.pools:
                for key_obj in self.pools[provider]:
                    if key_obj["key"] == key:
                        key_obj["cooldown_until"] = time.time() + cooldown_seconds
                        key_obj["in_use"] = False  # Free it from active use, but it's on cooldown
                        logger.warning(f"API Anahtarı Kotası Doldu: {provider} -> {cooldown_seconds}s beklemeye alındı.")
                        break

    @contextmanager
    def checkout_key(self, provider: str):
        """
        Context manager to safely checkout a key atomically and return it when done.
        Usage:
            with ApiKeyManager.get_instance().checkout_key("gemini") as key:
                if not key: raise Exception("No keys")
                # do api request...
        """
        key = None
        with self.pool_lock:
            if provider in self.pools and self.pools[provider]:
                current_time = time.time()
                for key_obj in self.pools[provider]:
                    if not key_obj["in_use"] and current_time >= key_obj["cooldown_until"]:
                        key = key_obj["key"]
                        key_obj["in_use"] = True
                        break

                if not key:
                    import random
                    logger.warning(
                        "Uyarı: %s için tüm anahtarlar meşgul veya kotası dolmuş. Rastgele bir anahtar deneniyor.",
                        provider,
                    )
                    chosen_obj = random.choice(self.pools[provider])
                    key = chosen_obj["key"]
                    chosen_obj["in_use"] = True

        try:
            yield key
        finally:
            if key:
                with self.pool_lock:
                    if provider in self.pools:
                        for key_obj in self.pools[provider]:
                            if key_obj["key"] == key:
                                key_obj["in_use"] = False
                                break
