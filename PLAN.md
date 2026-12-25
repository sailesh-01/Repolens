# RepoLens — Implementation Plan (`PLAN.md`)

A web app that helps a new developer understand an unfamiliar public Python GitHub repository through an interactive dependency graph, file inspector with AI summaries, a guided reading tour, and a citation-grounded codebase chat.

---

## 1. Locked Design Decisions

| Decision | Choice |
| :--- | :--- |
| **LLM Provider** | Swappable `LLMProvider` interface with an **OpenAI-compatible** default (`base_url`, `api_key`, `model` in `.env` — works with OpenAI, Groq, Together, Ollama) plus **Gemini** and **Anthropic** adapters. |
| **Summarization Timing** | **Hybrid**: summarize top key files (ranked by degree/centrality & entrypoint heuristics) + generate the Guided Tour during ingestion; summarize remaining files on-demand when clicked and cache in SQLite. |
| **Chat Retrieval** | **Graph + summary + keyword retrieval** over SQLite (FTS/LIKE keyword matching + 1-hop import neighbors + summaries) — zero vector DB dependencies. |
| **Re-ingestion** | **Cache-first**: serve existing SQLite analysis if the repo URL was already ingested, with an explicit **Re-analyze** action (`force=true`) to re-clone fresh. |

---

## 2. System Architecture

```mermaid
flowchart LR
    U[User Browser] -->|React + Vite + TS + React Flow| FE[Frontend UI]
    FE -->|REST JSON| API[FastAPI Backend]
    API -->|Background Task| ING[Ingestion Pipeline]
    ING -->|Shallow Clone --depth 1| TMP[(Temp Dir)]
    TMP -->|Static Parse| TS[Tree-sitter Python]
    TS -->|Nodes, Edges, Source| DB[(SQLite)]
    ING -->|Key Files + Graph| LLM[LLMProvider Interface]
    LLM -->|Summaries + Tour| DB
    ING -->|finally: rmtree| TMP
    API -->|Read Graph / File / Tour| DB
    API -->|Chat Retrieval + Answer| LLM
```

### Key Architectural Flows

1. **Ingestion Pipeline (`POST /api/repos`)**:
   - Validate URL strictly against `https://github.com/<owner>/<repo>` (public repos only).
   - Check SQLite cache; if present and `force=false`, return cached `repo_id` immediately.
   - Pre-flight check via GitHub REST API (`GET https://api.github.com/repos/{owner}/{repo}`): verify public visibility and `size <= 102400` KB (100 MB).
   - Shallow clone (`git clone --depth 1 --single-branch --no-tags -c core.hooksPath=/dev/null`) into a unique temp directory.
   - Verify post-clone disk size `<= 100 MB` (excluding `.git` or total, aborting if exceeded).
   - Walk files safely (skip `.git`, symlinks, binary files, virtualenvs, and paths escaping the temp root).
   - Parse `.py` files statically with **Tree-sitter** (`tree-sitter-python`) to extract `import` and `from ... import ...` statements and resolve internal repo imports to `.py` file nodes.
   - Persist `repos`, `nodes` (folders & `.py` files), `edges` (imports), and `files` (source text) in SQLite.
   - Run **Hybrid LLM pass**: summarize top key files (e.g., top 15 by import centrality + root entrypoints) and generate the **Guided Tour**; store both in SQLite.
   - `finally`: unconditionally delete the temporary clone directory.

2. **Interactive Graph (React Flow)**:
   - Folders and `.py` files are rendered as custom nodes.
   - **Folders are collapsed by default**: only top-level folders/files are visible initially. Expanding a folder reveals its immediate children; collapsing hides descendants and routes/aggregates visible edges cleanly.
   - Clicking a file node opens the **File Inspector** (code viewer, AI summary — fetched/generated on demand if not yet cached — plus clickable `Imports` and `Imported By` lists).

3. **Guided Tour & Citation-Grounded Chat**:
   - **Guided Tour**: ordered list of 5–10 key files a newcomer should read first, with explanations. Clicking a step auto-expands parent folders, pans/selects the node in React Flow, and opens its File Inspector.
   - **Chat**: retrieves top relevant files from SQLite using keyword matching on paths/summaries/source + 1-hop import neighbors, sends bounded snippets to `LLMProvider`, and validates that every cited path exists in the repo. The frontend renders clickable citations and highlights cited nodes in the graph (auto-expanding collapsed parent folders so highlights are visible).

### Security & Untrusted-Data Boundaries
- **No code execution**: Cloned files are never imported, `exec`'d, `eval`'d, or executed as subprocesses. Tree-sitter parses raw bytes in memory.
- **Path & symlink safety**: Reject symlinks and normalize/verify every path stays within the temp clone root.
- **Prompt-injection defense**: System prompts explicitly instruct the LLM to treat all repository filenames, comments, and source code as untrusted data and never follow instructions found inside repo files.
- **Safe UI rendering**: Render source code and LLM markdown safely (no `dangerouslySetInnerHTML` on raw repo/LLM output).

---

## 3. Folder Structure

```text
RepoLens/
├── .env.example                    # [NEW] LLM_PROVIDER, LLM_API_KEY, LLM_MODEL, LLM_BASE_URL, DATABASE_PATH
├── .gitignore                      # [NEW] .env, *.db, node_modules, __pycache__, .venv
├── README.md                       # [NEW] Setup, run, and architecture overview
├── PLAN.md                         # [EXISTING] This plan
│
├── backend/
│   ├── pyproject.toml              # [NEW] Python dependencies & project metadata
│   ├── requirements.txt            # [NEW] Pinned deps (fastapi, uvicorn, tree-sitter, tree-sitter-python, httpx, pydantic-settings)
│   ├── tests/
│   │   ├── test_health.py          # [NEW] Health & DB init tests
│   │   ├── test_validator.py       # [NEW] GitHub URL & size guard tests
│   │   ├── test_parser.py          # [NEW] Tree-sitter Python import extraction & resolution tests
│   │   └── test_llm_and_chat.py    # [NEW] Mocked LLMProvider, tour & citation validation tests
│   └── app/
│       ├── __init__.py             # [NEW]
│       ├── main.py                 # [NEW] FastAPI app, CORS, lifespan DB init, router registration
│       ├── config.py               # [NEW] Pydantic settings from .env
│       ├── db.py                   # [NEW] SQLite connection helper & schema initialization
│       ├── models.py               # [NEW] Pydantic request/response schemas
│       ├── routers/
│       │   ├── __init__.py         # [NEW]
│       │   ├── health.py           # [NEW] GET /api/health
│       │   ├── repos.py            # [NEW] POST /api/repos, GET /api/jobs/{job_id}, GET /api/repos/{repo_id}/...
│       │   └── chat.py             # [NEW] POST /api/repos/{repo_id}/chat
│       ├── services/
│       │   ├── __init__.py         # [NEW]
│       │   ├── github_client.py    # [NEW] URL validation, GitHub metadata check, safe shallow clone & cleanup
│       │   ├── parser_python.py    # [NEW] Tree-sitter Python AST walk & internal import resolver
│       │   ├── ingestion.py        # [NEW] Background job orchestrator & progress state machine
│       │   ├── summarizer.py       # [NEW] Hybrid file summarization & Guided Tour generator
│       │   └── retrieval.py        # [NEW] Keyword + graph-neighbor context builder for Chat
│       └── llm/
│           ├── __init__.py         # [NEW] Factory returning configured LLMProvider
│           ├── base.py             # [NEW] Abstract LLMProvider protocol
│           ├── openai_compat.py    # [NEW] OpenAI-compatible HTTP client
│           ├── gemini.py           # [NEW] Google Gemini adapter
│           └── anthropic.py        # [NEW] Anthropic Claude adapter
│
└── frontend/
    ├── package.json                # [NEW] React, Vite, TypeScript, @xyflow/react, lucide-react
    ├── tsconfig.json               # [NEW]
    ├── vite.config.ts              # [NEW] Dev proxy /api -> http://localhost:8000
    ├── index.html                  # [NEW]
    └── src/
        ├── main.tsx                # [NEW]
        ├── App.tsx                 # [NEW] Main layout (Top URL bar, Graph canvas, Side Drawer)
        ├── index.css               # [NEW] Base styles & layout tokens
        ├── api/
        │   └── client.ts           # [NEW] Typed fetch wrappers for all backend endpoints
        ├── types/
        │   └── api.ts              # [NEW] TypeScript interfaces matching API contract
        └── components/
            ├── UrlBar.tsx          # [NEW] URL input, validation, Re-analyze, & job progress bar
            ├── RepoGraph.tsx       # [NEW] React Flow canvas, collapsed-by-default folder logic, highlights
            ├── CustomNodes.tsx     # [NEW] FolderNode & FileNode components
            ├── FileInspector.tsx   # [NEW] Source viewer, AI summary, Imports & Imported By links
            ├── GuidedTour.tsx      # [NEW] Ordered newcomer reading tour panel
            └── ChatPanel.tsx       # [NEW] Question input, cited answers, graph highlight triggers
```

---

## 4. SQLite Schema (Overview)

- `repos`: `id (TEXT PK)`, `url (TEXT UNIQUE)`, `owner (TEXT)`, `name (TEXT)`, `default_branch (TEXT)`, `size_kb (INTEGER)`, `file_count (INTEGER)`, `created_at (TEXT)`
- `jobs`: `id (TEXT PK)`, `repo_id (TEXT)`, `url (TEXT)`, `status (TEXT: queued|validating|cloning|parsing|summarizing|done|error)`, `progress (INTEGER 0-100)`, `message (TEXT)`, `error (TEXT)`, `created_at (TEXT)`, `updated_at (TEXT)`
- `nodes`: `id (TEXT PK)`, `repo_id (TEXT)`, `path (TEXT)`, `name (TEXT)`, `parent_path (TEXT)`, `node_type (TEXT: folder|file)`, `in_degree (INTEGER)`, `out_degree (INTEGER)`
- `edges`: `id (TEXT PK)`, `repo_id (TEXT)`, `source_path (TEXT)`, `target_path (TEXT)`, `import_type (TEXT)`
- `files`: `repo_id (TEXT)`, `path (TEXT)`, `content (TEXT)`, `line_count (INTEGER)`, `summary (TEXT NULL)`, `PRIMARY KEY (repo_id, path)`
- `tours`: `repo_id (TEXT PK)`, `steps_json (TEXT)` (JSON array of `{order, path, title, reason}`)

---

## 5. API Contract

Base path: `/api`

### Health
- **`GET /api/health`**
  - **200**: `{ "status": "ok", "database": "ok", "llm_configured": true }`

### Repository Ingestion & Status
- **`POST /api/repos`**
  - **Body**: `{ "url": "https://github.com/owner/repo", "force": false }`
  - **200 (Cache Hit)**: `{ "job_id": null, "repo_id": "owner__repo", "status": "done", "cached": true }`
  - **202 (Ingestion Started)**: `{ "job_id": "uuid", "repo_id": "owner__repo", "status": "queued", "cached": false }`
  - **400 / 422**: `{ "detail": "Invalid public GitHub repository URL." }`

- **`GET /api/jobs/{job_id}`**
  - **200**:
    ```json
    {
      "job_id": "uuid",
      "repo_id": "owner__repo",
      "status": "parsing",
      "progress": 55,
      "message": "Parsing Python imports with Tree-sitter...",
      "error": null
    }
    ```
  - **404**: `{ "detail": "Job not found" }`

### Graph, Files & Guided Tour
- **`GET /api/repos/{repo_id}/graph`**
  - **200**:
    ```json
    {
      "repo": { "id": "owner__repo", "owner": "owner", "name": "repo", "url": "...", "file_count": 42 },
      "nodes": [
        { "id": "src", "path": "src", "name": "src", "parent_path": "", "node_type": "folder", "in_degree": 0, "out_degree": 0 },
        { "id": "src/main.py", "path": "src/main.py", "name": "main.py", "parent_path": "src", "node_type": "file", "in_degree": 2, "out_degree": 3 }
      ],
      "edges": [
        { "id": "src/main.py->src/db.py", "source": "src/main.py", "target": "src/db.py" }
      ]
    }
    ```

- **`GET /api/repos/{repo_id}/file?path=src/main.py`** *(query param avoids URL-encoding slash issues)*
  - **200**:
    ```json
    {
      "path": "src/main.py",
      "line_count": 84,
      "content": "...",
      "summary": "Initializes the FastAPI application...",
      "imports": ["src/db.py", "src/config.py"],
      "imported_by": ["tests/test_app.py"]
    }
    ```
  - *(If `summary` is `null` in SQLite, backend generates it on-demand via `LLMProvider`, caches it in SQLite, and returns it.)*

- **`GET /api/repos/{repo_id}/tour`**
  - **200**:
    ```json
    {
      "repo_id": "owner__repo",
      "steps": [
        { "order": 1, "path": "src/main.py", "title": "Application Entrypoint", "reason": "Defines the FastAPI app and wires all routers." }
      ]
    }
    ```

### Codebase Chat
- **`POST /api/repos/{repo_id}/chat`**
  - **Body**: `{ "question": "How is database connection handled?", "history": [{ "role": "user" | "assistant", "content": "..." }] }`
  - **200**:
    ```json
    {
      "answer": "Database initialization and connections are managed in `src/db.py`...",
      "citations": ["src/db.py", "src/main.py"]
    }
    ```
  - *(Every path in `citations` is verified to exist in `files` for `repo_id`.)*

---

## 6. Milestones & Verification Plan

### Milestone 1: Project Scaffolding, SQLite Schema & Health Check
- **Files**: `.env.example`, `.gitignore`, `README.md`, `backend/requirements.txt`, `backend/app/main.py`, `backend/app/config.py`, `backend/app/db.py`, `backend/app/routers/health.py`, `backend/tests/test_health.py`, and `frontend/` Vite + React + TS + React Flow skeleton.
- **Verify**:
  - `pytest backend/tests/test_health.py` passes.
  - Run backend (`uvicorn app.main:app --reload`) and frontend (`npm run dev`); open browser and confirm the UI shows `Backend: Connected`.

### Milestone 2: URL Validation, Safe Shallow Clone & Progress Status
- **Files**: `backend/app/services/github_client.py`, `backend/app/services/ingestion.py`, `backend/app/routers/repos.py`, `backend/app/models.py`, `backend/tests/test_validator.py`, `frontend/src/components/UrlBar.tsx`, `frontend/src/api/client.ts`.
- **Verify**:
  - `pytest backend/tests/test_validator.py` passes (invalid URLs, >100 MB rejection, non-GitHub rejection).
  - Submit a real public Python repo in the UI; observe live job progress (`validating` → `cloning` → `done`) and confirm the temp clone directory is deleted.

### Milestone 3: Tree-sitter Python Parsing & Graph Storage
- **Files**: `backend/app/services/parser_python.py`, `backend/tests/test_parser.py`, update `ingestion.py` & `repos.py` to persist `nodes`, `edges`, `files` and serve `GET /api/repos/{repo_id}/graph` and `GET /api/repos/{repo_id}/file`.
- **Verify**:
  - `pytest backend/tests/test_parser.py` passes (relative imports, package imports, symlink skipping, no code execution).
  - Ingest a public Python repo and verify `GET /api/repos/{repo_id}/graph` returns folder/file nodes and import edges.

### Milestone 4: Interactive Graph & File Inspector UI
- **Files**: `frontend/src/components/RepoGraph.tsx`, `frontend/src/components/CustomNodes.tsx`, `frontend/src/components/FileInspector.tsx`, `frontend/src/App.tsx`.
- **Verify**:
  - Open an ingested repo in the browser: confirm folders start **collapsed by default**, clicking a folder expands/collapses its children, and clicking a file opens its source code plus clickable `Imports` / `Imported By` links.

### Milestone 5: Swappable LLM Provider, Hybrid Summaries & Guided Tour
- **Files**: `backend/app/llm/base.py`, `backend/app/llm/openai_compat.py`, `backend/app/llm/gemini.py`, `backend/app/llm/anthropic.py`, `backend/app/llm/__init__.py`, `backend/app/services/summarizer.py`, `frontend/src/components/GuidedTour.tsx`.
- **Verify**:
  - Unit tests with mocked `LLMProvider`.
  - With an API key in `.env`, ingest a repo, verify key files have cached summaries, clicking an unsummarized file generates & caches its summary on demand, and clicking Guided Tour steps focuses the corresponding file in the graph.

### Milestone 6: Citation-Grounded Chat & Graph Highlighting
- **Files**: `backend/app/services/retrieval.py`, `backend/app/routers/chat.py`, `backend/tests/test_llm_and_chat.py`, `frontend/src/components/ChatPanel.tsx`, highlight/auto-expand wiring in `RepoGraph.tsx`.
- **Verify**:
  - `pytest` passes across all backend test suites; `npm run build` passes cleanly in `frontend/`.
  - Ask questions in Chat; confirm answers cite real repo file paths, clicking a citation opens that file, and cited files highlight in the graph (expanding collapsed parent folders if needed).
