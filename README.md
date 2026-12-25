# RepoLens — GitHub Repo Explainer

RepoLens helps developers understand unfamiliar public Python repositories. Paste a GitHub URL, explore an interactive folder-grouped dependency graph, inspect source files and import relationships, follow a Guided Tour, and ask questions with citation-grounded answers that highlight relevant files in the graph.

![RepoLens Workspace](docs/screenshot-workspace.png)

---

## Features

- **Safe Repository Ingestion**: Validates `https://github.com/<owner>/<repo>` URLs, enforces a 100 MB size cap and 30s clone timeout, shallow-clones into a temporary directory, parses Python files statically with Tree-sitter, and deletes the clone immediately.
- **Interactive Dependency Graph (React Flow)**: Groups files by folder (collapsed by default). Clicking a folder expands/collapses its children; clicking a file opens its source code and highlights connected `Imports` and `Imported by` edges and neighbor nodes.
- **Guided Tour**: Orders key modules by import connectivity so newcomers know which files to read first.
- **Citation-Grounded Codebase Chat**: Retrieves keyword-matched files plus 1-hop graph neighbors, treats all repository content as untrusted data, and highlights cited file paths on the graph.
- **Swappable LLM Provider**: Configured via `.env` (`LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`).

---

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, React Flow (`@xyflow/react`), Lucide Icons
- **Backend**: Python 3.13, FastAPI, Tree-sitter (`tree-sitter-python`), `httpx`, `python-dotenv`

---

## Local Setup

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the project root and add your LLM API key:

```bash
cp .env.example .env
```

```ini
LLM_PROVIDER=openai_compat
LLM_API_KEY=your-api-key-here
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

### 2. Start the Backend
```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```
The API will be available at `http://127.0.0.1:8000` (`GET /api/health`).

### 3. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Running Tests & Production Build

```bash
# Backend tests (23 tests)
cd backend
python -m pytest -v

# Frontend typecheck & production bundle
cd frontend
npm run build
```

---

## Docker Deployment

Ensure `.env` exists in the repository root, then run:

```bash
docker compose up --build -d
```

- Frontend (Nginx): `http://localhost:5173` (proxies `/api/*` to the backend container)
- Backend (FastAPI): `http://localhost:8000`

---

## Security & Limits

- **Public Python repos only** (v1), **100 MB maximum**
- **Never executes cloned code**: All parsing is performed statically via Tree-sitter
- **No symlink following**: `os.walk(..., followlinks=False)` + `is_symlink()` and root-containment checks
- **Prompt-injection defense**: Repository code is wrapped in per-request randomized delimiters and marked as untrusted data, never instructions
