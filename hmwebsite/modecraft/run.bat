@echo off
setlocal
set "PORT=8000"
set "URL=http://127.0.0.1:%PORT%/modecraft/index.htm"

start "ModeCraft local server" /min py -m http.server %PORT% --bind 127.0.0.1 --directory "%~dp0.."
timeout /t 2 /nobreak >nul
start "" "%URL%"
