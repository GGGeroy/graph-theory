@echo off
setlocal
cd /d "%~dp0"

if not exist "index.html" (
    echo index.html not found. Put start.bat in the project root.
    pause
    exit /b 1
)

set "PY="
py -3 --version >nul 2>&1 && set "PY=py -3"
if not defined PY (
    python --version >nul 2>&1 && set "PY=python"
)
if not defined PY (
    echo Python 3 is required to run the local web server.
    pause
    exit /b 1
)

%PY% -c "import http.server as h, webbrowser as w; s=h.ThreadingHTTPServer(('127.0.0.1', 0), h.SimpleHTTPRequestHandler); u='http://127.0.0.1:'+str(s.server_port)+'/'; print(u, flush=True); w.open(u); s.serve_forever()"
if errorlevel 1 pause