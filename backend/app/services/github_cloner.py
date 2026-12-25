from __future__ import annotations

import logging
import os
import re
import shutil
import stat
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from urllib.parse import urlparse

import httpx

logger = logging.getLogger(__name__)

MAX_REPO_BYTES = 100 * 1024 * 1024  # 100 MB
MAX_REPO_KB = 100 * 1024  # 102,400 KB
DEFAULT_CLONE_TIMEOUT_SECONDS = 30

_GITHUB_SEGMENT_RE = re.compile(r"^[A-Za-z0-9._-]+$")


class InvalidGitHubUrlError(ValueError):
    pass


class RepoTooLargeError(Exception):
    pass


class CloneTimeoutError(Exception):
    pass


class GitCloneError(Exception):
    pass


def validate_github_url(raw_url: str) -> tuple[str, str, str]:
    """Validate that raw_url is a clean public https://github.com/<owner>/<repo> URL."""
    if not isinstance(raw_url, str) or not raw_url.strip():
        raise InvalidGitHubUrlError("URL must be a non-empty string.")

    url = raw_url.strip()
    if any(ch.isspace() or ch in ";|&$`<>\"'\\" for ch in url):
        raise InvalidGitHubUrlError("URL contains disallowed characters.")

    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc.lower() != "github.com":
        raise InvalidGitHubUrlError("Only https://github.com/<owner>/<repo> URLs are supported.")

    if parsed.query or parsed.fragment or parsed.params:
        raise InvalidGitHubUrlError("URL must not contain query parameters or fragments.")

    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) != 2:
        raise InvalidGitHubUrlError("URL must point to a repository root: https://github.com/<owner>/<repo>.")

    owner, repo = parts
    if repo.endswith(".git"):
        repo = repo[:-4]

    if not owner or not repo or owner in {".", ".."} or repo in {".", ".."}:
        raise InvalidGitHubUrlError("Invalid GitHub owner or repository name.")

    if not _GITHUB_SEGMENT_RE.match(owner) or not _GITHUB_SEGMENT_RE.match(repo):
        raise InvalidGitHubUrlError("Owner and repository names may only contain letters, digits, '.', '_', and '-'.")

    normalized = f"https://github.com/{owner}/{repo}"
    return owner, repo, normalized


def fetch_repo_size_kb(owner: str, repo: str, timeout: float = 10.0) -> int | None:
    """Query GitHub API for public repo size in KB. Returns None if API is unreachable/rate-limited."""
    api_url = f"https://api.github.com/repos/{owner}/{repo}"
    try:
        resp = httpx.get(
            api_url,
            headers={"Accept": "application/vnd.github+json", "User-Agent": "RepoLens"},
            timeout=timeout,
        )
    except httpx.HTTPError:
        return None

    if resp.status_code == 404:
        raise GitCloneError("Public GitHub repository not found.")
    if resp.status_code != 200:
        return None

    data = resp.json()
    if data.get("private"):
        raise GitCloneError("Private repositories are not supported.")
    size = data.get("size")
    return int(size) if isinstance(size, int) else None


def shallow_clone(url: str, dest: Path, timeout: int = DEFAULT_CLONE_TIMEOUT_SECONDS) -> None:
    """Perform a shallow clone with hooks, redirects, interactive prompts, and symlinks disabled."""
    cmd = [
        "git",
        "clone",
        "--depth",
        "1",
        "--single-branch",
        "--no-tags",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.symlinks=false",
        "-c",
        "http.followRedirects=false",
        "--",
        url,
        str(dest),
    ]
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    try:
        subprocess.run(
            cmd,
            timeout=timeout,
            check=True,
            capture_output=True,
            text=True,
            env=env,
        )
    except subprocess.CalledProcessError as exc:
        logger.warning("git clone failed: %s", exc.stderr.strip())
        raise GitCloneError("Failed to clone public GitHub repository.") from exc


def get_dir_size_bytes(root: Path, limit_bytes: int = MAX_REPO_BYTES) -> int:
    """Compute directory size without following symlinks, stopping early if limit_bytes is exceeded."""
    total = 0
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames[:] = [d for d in dirnames if not (Path(dirpath) / d).is_symlink()]
        for fname in filenames:
            fpath = Path(dirpath) / fname
            if fpath.is_symlink():
                continue
            try:
                total += fpath.lstat().st_size
            except OSError:
                continue
            if total > limit_bytes:
                return total
    return total


def _handle_remove_readonly(func, path, _exc):
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


@contextmanager
def cloned_repo(
    raw_url: str,
    timeout: int = DEFAULT_CLONE_TIMEOUT_SECONDS,
    max_bytes: int = MAX_REPO_BYTES,
) -> Iterator[tuple[str, str, str, Path]]:
    """Validate URL, shallow-clone into a temp directory, enforce 100 MB & timeout, and always delete."""
    owner, repo, normalized_url = validate_github_url(raw_url)

    size_kb = fetch_repo_size_kb(owner, repo)
    if size_kb is not None and size_kb > MAX_REPO_KB:
        raise RepoTooLargeError(f"Repository size ({size_kb} KB) exceeds the 100 MB limit.")

    temp_parent = Path(tempfile.mkdtemp(prefix="repolens_"))
    clone_dir = temp_parent / "repo"
    try:
        try:
            shallow_clone(normalized_url, clone_dir, timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            raise CloneTimeoutError(f"Repository clone timed out after {timeout}s.") from exc

        actual_bytes = get_dir_size_bytes(clone_dir, limit_bytes=max_bytes)
        if actual_bytes > max_bytes:
            raise RepoTooLargeError("Cloned repository exceeds the 100 MB size limit.")

        yield owner, repo, normalized_url, clone_dir
    finally:
        shutil.rmtree(temp_parent, onexc=_handle_remove_readonly)
