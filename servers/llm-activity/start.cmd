@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem v0.8.15.8: Node.js is looked for the same way as by every other start.cmd (before, only "node" on PATH).
set "YAORI_ROOT=%~dp0..\.."
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)

set "LLM_ACTIVITY_URL="
for /f "delims=" %%U in ('call "%NODE_EXE%" "src\print-llm-activity-url.ts"') do set "LLM_ACTIVITY_URL=%%U"
rem v0.8.19.168: the server opens the page once it has started (opened here before, the browser showed an error page)
if defined LLM_ACTIVITY_URL if not defined YAORI_NO_BROWSER set "YAORI_OPEN_URL=%LLM_ACTIVITY_URL%"
"%NODE_EXE%" --import "./src/console-log.ts" src/server.ts
rem v0.8.13.29: an error that ended the program stays on the screen (it is also in data\log\console.txt).
if errorlevel 1 if not defined YAORI_HIDDEN_CONSOLE pause
