from app.config import Settings
from app.llm.base import LLMError, LLMProvider
from app.llm.openai_compat import OpenAICompatProvider


def build_llm_provider(settings: Settings) -> LLMProvider:
    if not settings.llm_api_key:
        raise LLMError("LLM_API_KEY is not configured in .env.")

    provider_name = settings.llm_provider.lower()
    if provider_name in {"openai_compat", "openai"}:
        return OpenAICompatProvider(
            api_key=settings.llm_api_key,
            model=settings.llm_model,
            base_url=settings.llm_base_url,
        )

    raise LLMError(f"Unsupported LLM_PROVIDER: {settings.llm_provider}")
