from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import init_db
from app.llm.base import LLMError, LLMProvider
from app.llm.factory import build_llm_provider
from app.models import AnalyzeRequest, AnalyzeResponse, ChatRequest, ChatResponse, TourResponse
from app.services.chat_service import answer_codebase_question
from app.services.github_cloner import (
    CloneTimeoutError,
    GitCloneError,
    InvalidGitHubUrlError,
    RepoTooLargeError,
    cloned_repo,
)
from app.services.parser_python import parse_python_repo
from app.services.rate_limiter import (
    CloneConcurrencyBusyError,
    CloneConcurrencyGuard,
    DailyQuotaTracker,
    SlidingWindowRateLimiter,
    get_client_ip,
)
from app.services.repo_store import repo_store
from app.services.tour_service import generate_guided_tour

_settings = get_settings()
analyze_limiter = SlidingWindowRateLimiter(max_requests=_settings.analyze_rate_limit_per_min, window_seconds=60)
chat_limiter = SlidingWindowRateLimiter(max_requests=_settings.chat_rate_limit_per_min, window_seconds=60)
daily_llm_quota = DailyQuotaTracker(daily_limit=_settings.daily_llm_limit)
clone_guard = CloneConcurrencyGuard(max_concurrent=_settings.max_concurrent_clones)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="RepoLens API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(_settings.cors_origins),
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def get_llm_provider() -> LLMProvider:
    return build_llm_provider(get_settings())


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_repo(payload: AnalyzeRequest, request: Request) -> AnalyzeResponse:
    client_ip = get_client_ip(request)
    if not analyze_limiter.allow(client_ip):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for repository analysis. Please wait a minute.",
        )
    try:
        with clone_guard.acquire():
            with cloned_repo(payload.url) as (owner, repo, normalized_url, clone_dir):
                nodes, edges, files = parse_python_repo(clone_dir)
                repo_id = f"{owner}__{repo}"
                repo_store.save(repo_id=repo_id, files=files, edges=edges)
                return AnalyzeResponse(
                    repo_id=repo_id,
                    repo_url=normalized_url,
                    owner=owner,
                    repo=repo,
                    nodes=nodes,
                    edges=edges,
                    files=files,
                )
    except CloneConcurrencyBusyError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except InvalidGitHubUrlError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RepoTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except CloneTimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except GitCloneError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/chat", response_model=ChatResponse)
def chat_with_repo(payload: ChatRequest, request: Request) -> ChatResponse:
    client_ip = get_client_ip(request)
    if not chat_limiter.allow(client_ip):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for chat. Please wait a minute.",
        )
    if not payload.question.strip():
        raise HTTPException(status_code=422, detail="Question must not be empty.")
    stored = repo_store.get(payload.repo_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Repository not found. Please analyze the repository first.")
    if not daily_llm_quota.consume():
        raise HTTPException(status_code=429, detail="Daily LLM request limit reached. Please try again tomorrow.")
    try:
        llm = get_llm_provider()
        answer, citations = answer_codebase_question(
            question=payload.question.strip(),
            files=stored.files,
            edges=stored.edges,
            llm=llm,
        )
        return ChatResponse(answer=answer, citations=citations)
    except LLMError as exc:
        status = 503 if "LLM_API_KEY" in str(exc) else 502
        raise HTTPException(status_code=status, detail=str(exc)) from exc


@app.get("/api/repos/{repo_id}/tour", response_model=TourResponse)
def get_guided_tour(repo_id: str) -> TourResponse:
    stored = repo_store.get(repo_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Repository not found. Please analyze the repository first.")
    if stored.tour is not None:
        return TourResponse(repo_id=repo_id, cached=True, steps=stored.tour)

    llm: LLMProvider | None = None
    if daily_llm_quota.consume():
        try:
            llm = get_llm_provider()
        except LLMError:
            llm = None

    steps = generate_guided_tour(stored.files, stored.edges, llm)
    repo_store.save_tour(repo_id, steps)
    return TourResponse(repo_id=repo_id, cached=False, steps=steps)
