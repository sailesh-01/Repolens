import os
import shutil
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.main import analyze_limiter, app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    analyze_limiter.reset()
    yield
    analyze_limiter.reset()


# ---------------------------------------------------------------------------
# 1. URL Validation Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "bad_url",
    [
        "",
        "not-a-url",
        "http://github.com/octocat/Hello-World",
        "https://gitlab.com/octocat/Hello-World",
        "file:///tmp/repo",
        "git@github.com:octocat/Hello-World.git",
        "https://github.com/octocat",
        "https://github.com/octocat/Hello-World/tree/main",
        "https://github.com/octocat/Hello-World?tab=readme",
        "https://github.com/octocat/repo;rm -rf /",
    ],
)
def test_rejects_invalid_github_urls(bad_url: str):
    resp = client.post("/api/analyze", json={"url": bad_url})
    assert resp.status_code in (400, 422)


# ---------------------------------------------------------------------------
# 2. Size Limit (100 MB) & Cleanup Tests
# ---------------------------------------------------------------------------


def test_rejects_repo_over_100mb_and_cleans_up(tmp_path: Path):
    created_dirs: list[Path] = []

    def fake_clone(url: str, dest: Path, timeout: int):
        created_dirs.append(dest)
        dest.mkdir(parents=True, exist_ok=True)
        # Create a sparse or dummy >100 MB file
        big_file = dest / "big.bin"
        with open(big_file, "wb") as f:
            f.seek(100 * 1024 * 1024 + 1)
            f.write(b"\0")

    with patch("app.services.github_cloner.shallow_clone", side_effect=fake_clone), patch(
        "app.services.github_cloner.fetch_repo_size_kb", return_value=1024
    ):
        resp = client.post(
            "/api/analyze", json={"url": "https://github.com/octocat/Hello-World"}
        )

    assert resp.status_code == 413
    assert len(created_dirs) == 1
    assert not created_dirs[0].exists(), "Temp clone folder must be deleted after 413"


def test_rejects_precheck_over_100mb_without_cloning():
    with patch("app.services.github_cloner.fetch_repo_size_kb", return_value=102401), patch(
        "app.services.github_cloner.shallow_clone"
    ) as mock_clone:
        resp = client.post(
            "/api/analyze", json={"url": "https://github.com/octocat/Hello-World"}
        )

    assert resp.status_code == 413
    mock_clone.assert_not_called()


# ---------------------------------------------------------------------------
# 3. Timeout Enforcement & Cleanup Tests
# ---------------------------------------------------------------------------


def test_clone_timeout_returns_504_and_cleans_up():
    created_dirs: list[Path] = []

    def slow_clone(url: str, dest: Path, timeout: int):
        created_dirs.append(dest)
        dest.mkdir(parents=True, exist_ok=True)
        raise subprocess.TimeoutExpired(cmd=["git", "clone"], timeout=timeout)

    with patch("app.services.github_cloner.shallow_clone", side_effect=slow_clone), patch(
        "app.services.github_cloner.fetch_repo_size_kb", return_value=100
    ):
        resp = client.post(
            "/api/analyze", json={"url": "https://github.com/octocat/Hello-World"}
        )

    assert resp.status_code == 504
    assert len(created_dirs) == 1
    assert not created_dirs[0].exists(), "Temp clone folder must be deleted after timeout"


# ---------------------------------------------------------------------------
# 4. Tree-sitter Parsing, Import Graph, Symlinks & No Code Execution
# ---------------------------------------------------------------------------


def test_parses_python_imports_ignores_symlinks_and_never_executes(tmp_path: Path):
    fixture = tmp_path / "fixture_repo"
    pkg = fixture / "pkg"
    pkg.mkdir(parents=True)

    (pkg / "__init__.py").write_text("", encoding="utf-8")
    (pkg / "utils.py").write_text("import os\n\ndef greet():\n    return 'hi'\n", encoding="utf-8")
    (pkg / "helper.py").write_text(
        "from pkg import utils\n\ndef run():\n    return utils.greet()\n", encoding="utf-8"
    )
    (pkg / "main.py").write_text(
        "import pkg.utils\nfrom .helper import run\n\nrun()\n", encoding="utf-8"
    )
    # Must NEVER be executed!
    (pkg / "evil.py").write_text(
        "raise RuntimeError('CODE_WAS_EXECUTED')\n", encoding="utf-8"
    )

    outside_file = tmp_path / "secret.py"
    outside_file.write_text("SECRET = '123'\n", encoding="utf-8")

    # Attempt to create a symlink (skip symlink assertion only if OS forbids symlinks)
    symlink_created = False
    try:
        os.symlink(outside_file, pkg / "linked_secret.py")
        symlink_created = True
    except OSError:
        symlink_created = False

    created_dirs: list[Path] = []

    def fake_clone(url: str, dest: Path, timeout: int):
        created_dirs.append(dest)
        shutil.copytree(fixture, dest, symlinks=True)

    with patch("app.services.github_cloner.shallow_clone", side_effect=fake_clone), patch(
        "app.services.github_cloner.fetch_repo_size_kb", return_value=50
    ):
        resp = client.post(
            "/api/analyze", json={"url": "https://github.com/octocat/sample-py"}
        )

    assert resp.status_code == 200, resp.text
    data = resp.json()

    node_ids = {n["id"] for n in data["nodes"]}
    assert "pkg" in node_ids
    assert "pkg/main.py" in node_ids
    assert "pkg/utils.py" in node_ids
    assert "pkg/helper.py" in node_ids
    assert "pkg/evil.py" in node_ids
    if symlink_created:
        assert "pkg/linked_secret.py" not in node_ids

    edge_pairs = {(e["source"], e["target"]) for e in data["edges"]}
    assert ("pkg/main.py", "pkg/utils.py") in edge_pairs
    assert ("pkg/main.py", "pkg/helper.py") in edge_pairs
    assert ("pkg/helper.py", "pkg/utils.py") in edge_pairs

    assert len(created_dirs) == 1
    assert not created_dirs[0].exists(), "Temp clone folder must be deleted after success"
