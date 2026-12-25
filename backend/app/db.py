from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from app.models import FileContent, GraphEdge, TourStep


def get_database_path() -> Path:
    raw = os.getenv("DATABASE_PATH", "repolens.db").strip() or "repolens.db"
    return Path(raw)


@contextmanager
def _connect(db_path: Path) -> Iterator[sqlite3.Connection]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def init_db(db_path: Path | None = None) -> None:
    """Create SQLite tables if missing so the app recovers cleanly if the DB file is wiped."""
    path = db_path or get_database_path()
    with _connect(path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS repos (
                repo_id TEXT PRIMARY KEY,
                files_json TEXT NOT NULL,
                edges_json TEXT NOT NULL,
                tour_json TEXT,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def db_save_repo(
    repo_id: str,
    files: dict[str, FileContent],
    edges: list[GraphEdge],
    db_path: Path | None = None,
) -> None:
    path = db_path or get_database_path()
    init_db(path)
    files_json = json.dumps({k: v.model_dump() for k, v in files.items()})
    edges_json = json.dumps([e.model_dump() for e in edges])
    now = datetime.now(timezone.utc).isoformat()
    with _connect(path) as conn:
        conn.execute(
            """
            INSERT INTO repos (repo_id, files_json, edges_json, tour_json, updated_at)
            VALUES (?, ?, ?, NULL, ?)
            ON CONFLICT(repo_id) DO UPDATE SET
                files_json = excluded.files_json,
                edges_json = excluded.edges_json,
                tour_json = NULL,
                updated_at = excluded.updated_at
            """,
            (repo_id, files_json, edges_json, now),
        )
        conn.commit()


def db_save_tour(
    repo_id: str,
    steps: list[TourStep],
    db_path: Path | None = None,
) -> None:
    path = db_path or get_database_path()
    init_db(path)
    tour_json = json.dumps([s.model_dump() for s in steps])
    with _connect(path) as conn:
        conn.execute(
            "UPDATE repos SET tour_json = ? WHERE repo_id = ?",
            (tour_json, repo_id),
        )
        conn.commit()


def db_load_repo(
    repo_id: str,
    db_path: Path | None = None,
) -> tuple[dict[str, FileContent], list[GraphEdge], list[TourStep] | None] | None:
    path = db_path or get_database_path()
    if not path.exists():
        init_db(path)
        return None
    init_db(path)
    with _connect(path) as conn:
        row = conn.execute(
            "SELECT files_json, edges_json, tour_json FROM repos WHERE repo_id = ?",
            (repo_id,),
        ).fetchone()
    if row is None:
        return None

    raw_files = json.loads(row["files_json"])
    raw_edges = json.loads(row["edges_json"])
    raw_tour = json.loads(row["tour_json"]) if row["tour_json"] else None

    files = {k: FileContent(**v) for k, v in raw_files.items()}
    edges = [GraphEdge(**e) for e in raw_edges]
    tour = [TourStep(**s) for s in raw_tour] if raw_tour is not None else None
    return files, edges, tour
