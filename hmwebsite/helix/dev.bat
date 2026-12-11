@echo off
setlocal
cd /d "%~dp0"

if "%~1"=="build-css" goto build-css
if "%~1"=="watch-css" goto watch-css

set "BIN=%~dp0..\node_modules\.bin"
if not exist "%BIN%\tsc.cmd" (
    echo TypeScript is missing from the parent hmwebsite node_modules.
    exit /b 1
)
if not exist "%BIN%\lessc.cmd" (
    echo LESS is missing from the parent hmwebsite node_modules.
    exit /b 1
)
if not exist "%BIN%\chokidar.cmd" (
    echo The LESS watcher is missing from the parent hmwebsite node_modules.
    exit /b 1
)
where py >nul 2>&1
if errorlevel 1 (
    echo Python launcher is required to run the web server.
    exit /b 1
)

call "%BIN%\tsc.cmd" -p tsconfig.json
if errorlevel 1 exit /b %errorlevel%
call "%~f0" build-css
if errorlevel 1 exit /b %errorlevel%

set "PORT=8000"
set "URL=http://127.0.0.1:%PORT%/helix/fx_finder.htm"
start "Helix Web Server" /min py -m http.server %PORT% --bind 127.0.0.1 --directory "%~dp0.."
start "Helix TypeScript Watcher" cmd /k ""%BIN%\tsc.cmd" -p tsconfig.json --watch"
start "Helix LESS Watcher" cmd /k ""%~f0" watch-css"
timeout /t 2 /nobreak >nul
start "" "%URL%"
echo Web server running at %URL%
echo Close the server and watcher windows to stop development.
exit /b 0

:build-css
call "%~dp0..\node_modules\.bin\lessc.cmd" --rewrite-urls=all resources\css\less\theme_default.less resources\css\theme_default.css
if errorlevel 1 exit /b %errorlevel%
call "%~dp0..\node_modules\.bin\lessc.cmd" --rewrite-urls=all resources\css\less\theme_dark.less resources\css\theme_dark.css
exit /b %errorlevel%

:watch-css
call "%~dp0..\node_modules\.bin\chokidar.cmd" "resources\css\less" -c "dev.bat build-css"
exit /b %errorlevel%
