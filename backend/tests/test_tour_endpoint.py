import json
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.models import FileContent, GraphEdge
from app.services.repo_store import repo_store
from app.services.tour_service import order_files_for_newcomer

client = TestClient(app)


def _seed_tour_repo(repo_id: str = "pallets__click"):
    files = {
        "src/click/__init__.py": FileContent(
            path="src/click/__init__.py",
            line_count=2,
            content="from .core import Command, Group\n",
        ),
        "src/click/core.py": FileContent(
            path="src/click/core.py",
            line_count=6,
            content="class Command:\n    pass\n\nclass Group(Command):\n    def add_command(self, cmd):\n        pass\n",
        ),
        "src/click/formatting.py": FileContent(
            path="src/click/formatting.py",
            line_count=2,
            content="def wrap_text(text):\n    return text\n",
        ),
        "tests/test_core.py": FileContent(
            path="tests/test_core.py",
            line_count=2,
            content="def test_command():\n    pass\n",
        ),
        "examples/demo.py": FileContent(
            path="examples/demo.py",
            line_count=2,
            content="def main():\n    pass\n",
        ),
    }
    edges = [
        GraphEdge(id="1", source="tests/test_core.py", target="src/click/formatting.py"),
        GraphEdge(id="2", source="examples/demo.py", target="src/click/formatting.py"),
        GraphEdge(id="3", source="src/click/__init__.py", target="src/click/core.py"),
        GraphEdge(id="4", source="src/click/core.py", target="src/click/formatting.py"),
    ]
    repo_store.clear()
    repo_store.save(repo_id=repo_id, files=files, edges=edges)
    return repo_id, files, edges


def test_tour_ordering_puts_entrypoint_first_and_excludes_tests_and_examples():
    _, files, edges = _seed_tour_repo()
    ordered = order_files_for_newcomer(files, edges)

    assert "tests/test_core.py" not in ordered
    assert "examples/demo.py" not in ordered
    assert ordered[0] == "src/click/__init__.py"
    assert ordered.index("src/click/core.py") < ordered.index("src/click/formatting.py")


def test_tour_endpoint_uses_llm_and_caches_result():
    repo_id, _, _ = _seed_tour_repo()
    calls = {"count": 0}

    class FakeLLM:
        def complete(self, system_prompt: str, user_prompt: str) -> str:
            calls["count"] += 1
            assert "class Command:" in user_prompt
            return json.dumps(
                [
                    {
                        "path": "src/click/__init__.py",
                        "title": "Public Package Exports",
                        "what": "Re-exports the primary Click classes from the package root.",
                        "why": "Start here to see the public API surface.",
                        "symbols": ["Command", "Group"],
                    },
                    {
                        "path": "src/click/core.py",
                        "title": "Core Command Model",
                        "what": "Defines Command and Group execution primitives.",
                        "why": "Read this next to understand how commands are structured and nested.",
                        "symbols": ["Command", "Group", "Group.add_command"],
                    },
                    {
                        "path": "src/click/formatting.py",
                        "title": "Help Text Formatting",
                        "what": "Provides text wrapping helpers for CLI help output.",
                        "why": "Read this after core concepts to see how help output is formatted.",
                        "symbols": ["wrap_text"],
                    },
                ]
            )

    with patch("app.main.get_llm_provider", return_value=FakeLLM()):
        r1 = client.get(f"/api/repos/{repo_id}/tour")
        r2 = client.get(f"/api/repos/{repo_id}/tour")

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert calls["count"] == 1  # Cached on second request!

    d1 = r1.json()
    d2 = r2.json()
    assert d1["cached"] is False
    assert d2["cached"] is True
    assert d1["steps"][1]["symbols"] == ["Command", "Group", "Group.add_command"]
    assert "Defines Command and Group" in d1["steps"][1]["what"]
