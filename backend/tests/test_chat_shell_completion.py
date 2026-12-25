from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.models import FileContent, GraphEdge
from app.services.repo_store import repo_store

client = TestClient(app)


def test_shell_completion_retrieves_core_and_types_chunks_without_truncation():
    filler = "\n".join(f"CONST_{i} = {i}" for i in range(450))  # > 5500 chars before methods
    core_content = (
        f"{filler}\n\n"
        "class Parameter:\n"
        "    def shell_complete(self, ctx, incomplete):\n"
        "        return self.type.shell_complete(ctx, self, incomplete)\n"
    )
    types_content = (
        f"{filler}\n\n"
        "class ParamType:\n"
        "    def shell_complete(self, ctx, param, incomplete):\n"
        "        return []\n"
    )
    shell_comp_content = (
        "class ShellComplete:\n"
        "    def get_completions(self, args, incomplete):\n"
        "        return []\n"
    )
    other_content = "def echo(msg):\n    print(msg)\n"

    files = {
        "src/click/core.py": FileContent(
            path="src/click/core.py",
            line_count=len(core_content.splitlines()),
            content=core_content,
        ),
        "src/click/types.py": FileContent(
            path="src/click/types.py",
            line_count=len(types_content.splitlines()),
            content=types_content,
        ),
        "src/click/shell_completion.py": FileContent(
            path="src/click/shell_completion.py",
            line_count=len(shell_comp_content.splitlines()),
            content=shell_comp_content,
        ),
        "src/click/termui.py": FileContent(
            path="src/click/termui.py",
            line_count=2,
            content=other_content,
        ),
    }
    edges = [
        GraphEdge(
            id="src/click/core.py->src/click/types.py",
            source="src/click/core.py",
            target="src/click/types.py",
        ),
        GraphEdge(
            id="src/click/core.py->src/click/shell_completion.py",
            source="src/click/core.py",
            target="src/click/shell_completion.py",
        ),
    ]

    repo_store.clear()
    repo_store.save("pallets__click", files=files, edges=edges)

    captured: dict[str, str] = {}

    class FakeLLM:
        def complete(self, system_prompt: str, user_prompt: str) -> str:
            captured["system"] = system_prompt
            captured["user"] = user_prompt
            return (
                "Shell completion is handled by `src/click/shell_completion.py`, "
                "`src/click/core.py` (`Parameter.shell_complete`), and "
                "`src/click/types.py` (`ParamType.shell_complete`)."
            )

    with patch("app.main.get_llm_provider", return_value=FakeLLM()):
        resp = client.post(
            "/api/chat",
            json={"repo_id": "pallets__click", "question": "Which files handle shell completion?"},
        )

    assert resp.status_code == 200, resp.text
    data = resp.json()

    # All three files must be in the retrieved prompt AND their shell_complete methods must NOT be cut off
    assert "src/click/core.py" in captured["user"]
    assert "src/click/types.py" in captured["user"]
    assert "src/click/shell_completion.py" in captured["user"]
    assert "def shell_complete(self, ctx, incomplete):" in captured["user"]
    assert "def shell_complete(self, ctx, param, incomplete):" in captured["user"]

    # Citations must include all three files
    assert "src/click/core.py" in data["citations"]
    assert "src/click/types.py" in data["citations"]
    assert "src/click/shell_completion.py" in data["citations"]
