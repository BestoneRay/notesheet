@echo off
REM ---------------------------------------------------------------
REM  Start the notes app on localhost.
REM
REM  用 tools/serve.py 而非 python -m http.server，因為後者在某些
REM  Python 版本對 .mjs 回錯誤 MIME type，會導致 Milkdown 載入失敗、
REM  整頁空白。serve.py 強制正確的 MIME type。
REM
REM  Do NOT open index.html with file:// -- ES Modules need http.
REM  Do NOT serve on a LAN IP -- File System Access API needs
REM  a secure context (localhost or https only).
REM ---------------------------------------------------------------
cd /d "%~dp0"

where python >nul 2>&1
if errorlevel 1 (
  echo [NG] Python not found in PATH.
  echo      Install Python 3 or serve this folder with any static server.
  pause
  exit /b 1
)

echo [OK] Starting server on http://localhost:8765
echo      Press Ctrl+C to stop.
start "" http://localhost:8765
python tools\serve.py 8765
