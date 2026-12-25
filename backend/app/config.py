from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
_BACKEND_ENV = Path(__file__).resolve().parents[1] / ".env"

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def validate_llm_base_url(raw_url: str) -> str:
    """Require https:// for remote LLM endpoints; allow http:// only for localhost dev."""
    parsed = urlparse(raw_url.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme == "https" and host:
        return raw_url.strip().rstrip("/")
    if parsed.scheme == "http" and host in _LOCAL_HOSTS:
        return raw_url.strip().rstrip("/")
    raise ValueError("LLM_BASE_URL must use https:// (or http://localhost for local models).")


@dataclass(frozen=True)
class Settings:
    llm_provider: str
    llm_api_key: str
    llm_model: str
    llm_base_url: str
    cors_origins: tuple[str, ...]
    analyze_rate_limit_per_min: int
    chat_rate_limit_per_min: int
    daily_llm_limit: int
    max_concurrent_clones: int


def get_settings() -> Settings:
    load_dotenv(_ROOT_ENV, override=True)
    load_dotenv(_BACKEND_ENV, override=True)
    raw_base_url = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
    raw_cors = os.getenv(
        "ALLOWED_ORIGIN",
        os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"),
    )
    cors_origins = tuple(o.strip().rstrip("/") for o in raw_cors.split(",") if o.strip())
    return Settings(
        llm_provider=os.getenv("LLM_PROVIDER", "openai_compat").strip(),
        llm_api_key=os.getenv("LLM_API_KEY", "").strip(),
        llm_model=os.getenv("LLM_MODEL", "gpt-4o-mini").strip(),
        llm_base_url=validate_llm_base_url(raw_base_url),
        cors_origins=cors_origins,
        analyze_rate_limit_per_min=int(os.getenv("ANALYZE_RATE_LIMIT_PER_MIN", "5")),
        chat_rate_limit_per_min=int(os.getenv("CHAT_RATE_LIMIT_PER_MIN", "20")),
        daily_llm_limit=int(os.getenv("DAILY_LLM_LIMIT", "200")),
        max_concurrent_clones=int(os.getenv("MAX_CONCURRENT_CLONES", "2")),
    )
