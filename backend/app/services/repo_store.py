from __future__ import annotations

import logging
import threading
from collections import OrderedDict
from dataclasses import dataclass

from app.db import db_load_repo, db_save_repo, db_save_tour
from app.models import FileContent, GraphEdge, TourStep

logger = logging.getLogger(__name__)


@dataclass
class StoredRepo:
    repo_id: str
    files: dict[str, FileContent]
    edges: list[GraphEdge]
    tour: list[TourStep] | None = None


class RepoStore:
    """Thread-safe in-memory LRU cache backed by SQLite (recovers if DB is wiped)."""

    def __init__(self, max_items: int = 20) -> None:
        self._max_items = max_items
        self._items: OrderedDict[str, StoredRepo] = OrderedDict()
        self._lock = threading.Lock()

    def save(self, repo_id: str, files: dict[str, FileContent], edges: list[GraphEdge]) -> None:
        with self._lock:
            if repo_id in self._items:
                self._items.move_to_end(repo_id)
            self._items[repo_id] = StoredRepo(repo_id=repo_id, files=files, edges=edges)
            while len(self._items) > self._max_items:
                self._items.popitem(last=False)
        try:
            db_save_repo(repo_id, files, edges)
        except Exception as exc:
            logger.warning("SQLite save_repo failed (continuing in-memory): %s", exc)

    def get(self, repo_id: str) -> StoredRepo | None:
        with self._lock:
            item = self._items.get(repo_id)
            if item is not None:
                self._items.move_to_end(repo_id)
                return item

        try:
            loaded = db_load_repo(repo_id)
        except Exception as exc:
            logger.warning("SQLite load_repo failed: %s", exc)
            return None

        if loaded is None:
            return None

        files, edges, tour = loaded
        restored = StoredRepo(repo_id=repo_id, files=files, edges=edges, tour=tour)
        with self._lock:
            self._items[repo_id] = restored
            while len(self._items) > self._max_items:
                self._items.popitem(last=False)
        return restored

    def save_tour(self, repo_id: str, steps: list[TourStep]) -> None:
        with self._lock:
            item = self._items.get(repo_id)
            if item is not None:
                item.tour = steps
        try:
            db_save_tour(repo_id, steps)
        except Exception as exc:
            logger.warning("SQLite save_tour failed: %s", exc)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


repo_store = RepoStore()
