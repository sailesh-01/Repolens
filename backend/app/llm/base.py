from typing import Protocol


class LLMError(Exception):
    pass


class LLMProvider(Protocol):
    def complete(self, system_prompt: str, user_prompt: str) -> str:
        """Send a system and user prompt and return the assistant text."""
        ...
