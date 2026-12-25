# RepoLens

Explore any unfamiliar public Python repository as an interactive dependency graph, inspect source files, follow an AI-guided reading tour, and ask citation-grounded questions.

**Live Demo:** `https://<your-app>.vercel.app` *(replace with your deployed Vercel URL)*

![RepoLens Workspace](docs/screenshot-workspace.png)

---

## Features

- **Safe GitHub Ingestion**: Validates `https://github.com/<owner>/<repo>` URLs, checks repo size (≤ 100 MB), shallow-clones (`--depth 1`) with a 30s timeout into a temporary directory, parses Python files statically without executing repo code or following symlinks, and deletes the clone immediately.
- **Interactive Dependency Graph**: Uses React Flow + ELK.js for a left-to-right layered layout grouped inside labelled folder boxes (collapsed by default), with unconnected files grouped separately, file search, and a **Fit view** control.
- **Two-Colour Connection Highlighting & File Inspector**: Clicking a file node opens its line-numbered source code, highlights outgoing **Imports** (blue) and incoming **Imported by** (green) edges/nodes, and collapses long reference lists to 5 items with a `+N more` toggle.
- **Guided Tour**: Orders non-test, non-example modules from public entry points to core concepts to supporting details, uses the configured LLM (or AST fallback) to summarize what each file does, why to read it, and 2–3 key symbols, caches the tour per repo, and zooms to each step.
- **Citation-Grounded Codebase Chat**: Combines keyword/stem search over paths, AST symbol names, and function/class chunks with 1-hop import neighbors, wraps repo code in randomized untrusted-data boundaries, renders GFM Markdown (including horizontally scrollable tables), and highlights cited files and the edges between them.
- **Production Guards**: Per-IP rate limits on `/api/analyze` and `/api/chat`, a daily UTC LLM request cap, a concurrent clone limit, and automatic SQLite schema recovery if the database file is wiped on restart.

---

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, React Flow (`@xyflow/react`), ELK.js (`elkjs`), `react-markdown` + `remark-gfm`, Lucide Icons
- **Backend**: Python 3.13, FastAPI, Tree-sitter (`tree-sitter-python`), SQLite, `httpx`, `python-dotenv`
- **LLM**: Swappable `LLMProvider` interface with an OpenAI-compatible client

---

## Architecture

```mermaid
flowchart LR
    User["Developer Browser (Vercel / Vite)"] -->|HTTPS JSON| API["FastAPI Backend (Render / Docker)"]
    API -->|Rate Limit & Clone Guard| Cloner["Safe Shallow Cloner (Temp Dir)"]
    Cloner -->|Static Bytes, No Execution| Parser["Tree-sitter Python Parser"]
    Parser -->|Nodes, Edges, Files| Store["In-Memory LRU + SQLite"]
    Cloner -->|finally: rmtree| Cloner
    API -->|AST Chunks + Untrusted Data Tags| LLM["OpenAI-Compatible LLM"]
    API -->|Order & Cache Tour| Tour["Guided Tour Service"]
    Store -->|Read / Recover| API
```

---

## Local Setup

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and add your LLM API key:

```bash
cp .env.example .env
```

### 2. Start the Backend
```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

### 3. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. On Windows, you can also run `.\start.bat` from the repo root to launch both servers.

### Running Tests & Build
```bash
# Backend tests (31 tests)
cd backend
python -m pytest -v

# Frontend typecheck & production bundle
cd frontend
npm run build
```

---

## Environment Variables

### Backend (`backend/` / Render)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `LLM_PROVIDER` | `openai_compat` | LLM provider identifier |
| `LLM_API_KEY` | *(empty)* | API key for your LLM provider |
| `LLM_MODEL` | `gpt-4o-mini` | Model ID (e.g. `openai/gpt-oss-120b` on Groq) |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | HTTPS base URL (or `http://localhost` for local models) |
| `ALLOWED_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed CORS origins |
| `ANALYZE_RATE_LIMIT_PER_MIN` | `5` | Max `/api/analyze` requests per minute per IP |
| `CHAT_RATE_LIMIT_PER_MIN` | `20` | Max `/api/chat` requests per minute per IP |
| `DAILY_LLM_LIMIT` | `200` | Max total LLM requests per UTC day |
| `MAX_CONCURRENT_CLONES` | `2` | Max simultaneous `git clone` operations |
| `DATABASE_PATH` | `repolens.db` | SQLite database file path |

### Frontend (`frontend/` / Vercel)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | *(empty — uses Vite `/api` proxy locally)* | Deployed backend base URL (e.g. `https://your-backend.onrender.com`) |

---

## Limitations

- **Public Python repositories only** in version 1 (no private repos, login, or other languages).
- **100 MB maximum repository size** and 30-second clone timeout.
- **Cold starts on free hosting**: If deployed on Render's free tier, the backend may take up to ~1 minute to wake up on the first request after inactivity, and ephemeral disk restarts wipe cached SQLite state (the app recreates the empty database automatically).
