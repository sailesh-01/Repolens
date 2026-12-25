from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from fastapi import Request


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowRateLimiter:
    """Thread-safe per-IP sliding window rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


class DailyQuotaTracker:
    """Thread-safe UTC daily cap for LLM requests."""

    def __init__(self, daily_limit: int) -> None:
        self.daily_limit = daily_limit
        self._day: str = ""
        self._count: int = 0
        self._lock = threading.Lock()

    def consume(self) -> bool:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        with self._lock:
            if self._day != today:
                self._day = today
                self._count = 0
            if self._count >= self.daily_limit:
                return False
            self._count += 1
            return True

    def reset(self) -> None:
        with self._lock:
            self._day = ""
            self._count = 0


class CloneConcurrencyBusyError(Exception):
    pass


class CloneConcurrencyGuard:
    """Limits concurrent git clones to protect disk and CPU."""

    def __init__(self, max_concurrent: int = 2) -> None:
        self._sem = threading.BoundedSemaphore(max_concurrent)

    @contextmanager
    def acquire(self) -> Iterator[None]:
        acquired = self._sem.acquire(blocking=False)
        if not acquired:
            raise CloneConcurrencyBusyError(
                "Server is currently cloning other repositories. Please retry in a few seconds."
            )
        try:
            yield
        finally:
            self._sem.release()
