from __future__ import annotations

import logging

import httpx

from app.llm.base import LLMError

logger = logging.getLogger(__name__)


class OpenAICompatProvider:
    """OpenAI-compatible chat completions client (OpenAI, Groq, Together, Ollama, etc.)."""

    def __init__(self, api_key: str, model: str, base_url: str, timeout: float = 45.0) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def complete(self, system_prompt: str, user_prompt: str) -> str:
        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.2,
        }
        try:
            resp = httpx.post(url, headers=headers, json=payload, timeout=self.timeout)
        except httpx.HTTPError as exc:
            logger.warning("LLM HTTP error: %s", exc)
            raise LLMError("LLM provider request failed.") from exc

        if resp.status_code >= 400:
            logger.warning("LLM provider returned status %s", resp.status_code)
            raise LLMError(f"LLM provider returned status {resp.status_code}.")

        data = resp.json()
        try:
            return str(data["choices"][0]["message"]["content"]).strip()
        except (KeyError, IndexError, TypeError) as exc:
            raise LLMError("Unexpected response format from LLM provider.") from exc
