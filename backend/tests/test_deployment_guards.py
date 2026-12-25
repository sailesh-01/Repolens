from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.db import db_load_repo, db_save_repo, init_db
from app.main import analyze_limiter, app, chat_limiter, clone_guard, daily_llm_quota
from app.models import FileContent, GraphEdge
from app.services.repo_store import repo_store

client = TestClient(app)


def test_sqlite_recovers_after_db_file_wiped(tmp_path: Path):
    db_file = tmp_path / "ephemeral.db"
    init_db(db_file)
    files = {"a.py": FileContent(path="a.py", line_count=1, content="x = 1\n")}
    edges = [GraphEdge(id="1", source="a.py", target="b.py")]
    db_save_repo("owner__repo", files, edges, db_path=db_file)
    assert db_load_repo("owner__repo", db_path=db_file) is not None

    # Simulate Render ephemeral disk wipe
    db_file.unlink()
    assert not db_file.exists()

    # App recovers cleanly: recreates table and returns None instead of crashing
    assert db_load_repo("owner__repo", db_path=db_file) is None
    assert db_file.exists()


def test_rate_limit_on_analyze_and_chat():
    analyze_limiter.reset()
    chat_limiter.reset()
    daily_llm_quota.reset()
    repo_store.clear()

    # Exhaust analyze rate limit (default 5/min) with invalid URLs (422 before clone, still rate-limited)
    for _ in range(analyze_limiter.max_requests):
        r = client.post("/api/analyze", json={"url": "https://gitlab.com/a/b"})
        assert r.status_code == 422

    r_limited = client.post("/api/analyze", json={"url": "https://gitlab.com/a/b"})
    assert r_limited.status_code == 429

    # Exhaust chat rate limit
    repo_store.save("o__r", {"a.py": FileContent(path="a.py", line_count=1, content="x=1")}, [])
    with patch("app.main.get_llm_provider") as mock_llm:
        mock_llm.return_value.complete.return_value = "See `a.py`."
        for _ in range(chat_limiter.max_requests):
            r = client.post("/api/chat", json={"repo_id": "o__r", "question": "hi"})
            assert r.status_code == 200

        r_chat_limited = client.post("/api/chat", json={"repo_id": "o__r", "question": "hi"})
        assert r_chat_limited.status_code == 429

    analyze_limiter.reset()
    chat_limiter.reset()
    daily_llm_quota.reset()


def test_daily_llm_quota_enforced():
    chat_limiter.reset()
    daily_llm_quota.reset()
    repo_store.clear()
    repo_store.save("o__r", {"a.py": FileContent(path="a.py", line_count=1, content="x=1")}, [])

    with patch.object(daily_llm_quota, "daily_limit", 1), patch("app.main.get_llm_provider") as mock_llm:
        mock_llm.return_value.complete.return_value = "See `a.py`."
        r1 = client.post("/api/chat", json={"repo_id": "o__r", "question": "hi"})
        assert r1.status_code == 200

        r2 = client.post("/api/chat", json={"repo_id": "o__r", "question": "hi again"})
        assert r2.status_code == 429

    daily_llm_quota.reset()
    chat_limiter.reset()


def test_concurrent_clone_limit_returns_503():
    analyze_limiter.reset()
    # Exhaust both semaphore slots
    with clone_guard.acquire(), clone_guard.acquire():
        r = client.post("/api/analyze", json={"url": "https://github.com/octocat/Hello-World"})
        assert r.status_code == 503
    analyze_limiter.reset()
