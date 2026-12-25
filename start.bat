@echo off
setlocal

cd /d "%~dp0"

if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env" >nul
        echo Created .env from .env.example. Add your LLM_API_KEY in .env to enable Codebase Chat.
    )
)

echo Starting RepoLens Backend on http://127.0.0.1:8000 ...
start "RepoLens Backend" cmd /k "cd /d "%~dp0backend" && python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"

echo Starting RepoLens Frontend on http://localhost:5173 ...
start "RepoLens Frontend" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev"

echo.
echo RepoLens is starting in two windows:
echo   Frontend: http://localhost:5173
echo   Backend:  http://127.0.0.1:8000
echo.
endlocal
