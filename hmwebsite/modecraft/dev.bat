@echo off
setlocal

echo ModeCraft Development Server
echo =============================
echo.
echo Starting TypeScript and LESS watchers and web server...
echo.

if not exist "%~dp0..\node_modules\.bin\lessc.cmd" (
    echo LESS dependencies are missing. Run npm install in the parent hmwebsite folder first.
    exit /b 1
)
if not exist "%~dp0..\node_modules\.bin\chokidar.cmd" (
    echo LESS watcher is missing. Run npm install in the parent hmwebsite folder first.
    exit /b 1
)

set "PORT=8000"
set "URL=http://127.0.0.1:%PORT%/modecraft/index.htm"

REM Start web server in background
start "ModeCraft Web Server" /min py -m http.server %PORT% --bind 127.0.0.1 --directory "%~dp0.."

REM Start TypeScript watcher
start "ModeCraft TypeScript Watcher" cmd /k "cd /d "%~dp0" && echo TypeScript Watcher running. Press Ctrl+C to stop. && tsc --watch"

REM Compile LESS and watch for changes
start "ModeCraft LESS Watcher" /D "%~dp0.." cmd /k "npm run modecraft:watch-css"

REM Wait for server to start, then open browser
timeout /t 2 /nobreak >nul
start "" "%URL%"

echo.
echo Web server running at %URL%
echo TypeScript watcher is monitoring src\*.ts
echo LESS watcher is monitoring resources\css\less
echo.
pause
