@echo off
echo ModeCraft TypeScript Watcher
echo.
echo Watching TypeScript files for changes and compiling to JavaScript...
echo Press Ctrl+C to stop.
echo.
cd /d "%~dp0"
tsc --watch
pause
