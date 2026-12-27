@echo off
setlocal
where node >nul 2>&1
if errorlevel 1 (
    echo Node.js is required to run the tests.
    pause
    exit /b 1
)

set "REPORT="
set "RESULT=1"
for /f "tokens=1,* delims=|" %%A in ('node "%~dp0tests\run-report.cjs"') do (
    set "RESULT=%%A"
    set "REPORT=%%B"
)
if not defined REPORT (
    echo Could not generate the test report.
    pause
    exit /b 1
)
start "" "%REPORT%"
exit /b %RESULT%
