import threading
import time
import pytest
from llm_manager.core.api_key_manager import ApiKeyManager


def test_api_key_manager_initialization():
    manager = ApiKeyManager()
    manager.initialize_provider("test_init", ["key_a", "key_b"])
    assert len(manager.pools["test_init"]) == 2
    assert manager.pools["test_init"][0]["key"] == "key_a"
    assert manager.pools["test_init"][0]["in_use"] is False


def test_api_key_manager_cooldown():
    manager = ApiKeyManager()
    manager.initialize_provider("test_cooldown", ["key_single"])
    manager.set_key_cooldown("test_cooldown", "key_single", cooldown_seconds=10)
    key_obj = manager.pools["test_cooldown"][0]
    assert key_obj["cooldown_until"] > time.time()
    assert key_obj["in_use"] is False


def test_api_key_manager_atomic_checkout_no_race():
    manager = ApiKeyManager()
    keys = [f"key_{i}" for i in range(10)]
    manager.initialize_provider("test_race", keys)

    checked_out_keys = []
    errors = []

    def worker():
        try:
            with manager.checkout_key("test_race") as k:
                if k:
                    checked_out_keys.append(k)
                    time.sleep(0.02)
        except Exception as e:
            errors.append(e)

    threads = [threading.Thread(target=worker) for _ in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert len(errors) == 0
    assert len(checked_out_keys) == 10
    # Every key should have been uniquely checked out since 10 keys for 10 threads
    assert len(set(checked_out_keys)) == 10
