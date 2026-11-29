@echo off
setlocal
pushd "%~dp0" || exit /b 1

py -3 -c "import http.server, webbrowser; server = http.server.ThreadingHTTPServer(('127.0.0.1', 8000), http.server.SimpleHTTPRequestHandler); print('Serving on http://127.0.0.1:8000/ (press Ctrl+C to stop)', flush=True); webbrowser.open('http://127.0.0.1:8000/index.html'); server.serve_forever()"
if errorlevel 1 (
    echo Failed to start the server. Ensure Python 3 is installed and port 8000 is available.
    pause
    popd
    exit /b 1
)
popd
