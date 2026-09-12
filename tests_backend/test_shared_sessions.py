from unittest.mock import MagicMock
import time
from llm_manager.core.session_manager import SessionManager


def test_share_session_memory_fallback():
    manager = SessionManager("https://mock.supabase.co", "mock_key")
    # Mock get_session to return valid session
    manager.get_session = MagicMock(return_value={"session_id": "sess-test-1", "session_name": "Test Sohbet"})
    # Mock client table to simulate table not created yet (fallback to memory/file)
    mock_client = MagicMock()
    mock_client.table.side_effect = Exception("table shared_sessions does not exist")
    manager._client_for = MagicMock(return_value=mock_client)

    pub_id = manager.share_session("sess-test-1", "user-1", "token-1")
    assert pub_id is not None
    assert len(pub_id) > 10

    # Getting shared session should return the cached info
    shared = manager.get_shared_session(pub_id)
    assert shared is not None
    assert shared["session_id"] == "sess-test-1"


def test_shared_session_ttl_expiration():
    manager = SessionManager("https://mock.supabase.co", "mock_key")
    manager.get_session = MagicMock(return_value={"session_id": "sess-exp-1", "session_name": "Expiring"})
    mock_client = MagicMock()
    mock_client.table.side_effect = Exception("no db table")
    manager._client_for = MagicMock(return_value=mock_client)

    pub_id = manager.share_session("sess-exp-1", "user-1", "token-1")
    assert pub_id is not None

    # Manually backdate created_at to trigger expiration
    links = manager._load_shared_links()
    if pub_id in links:
        links[pub_id]["created_at"] = int(time.time()) - 1_000_000
        manager._save_shared_links(links)

    # Should now be expired and return None
    assert manager.get_shared_session(pub_id) is None
