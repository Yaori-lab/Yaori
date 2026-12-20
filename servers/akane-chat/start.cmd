@echo off
setlocal EnableExtensions
cd /d "%~dp0"

if defined NODE_EXE goto node_found
where node.exe >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"

:node_found
if exist "%~dp0config\independent-character-secrets.cmd" call "%~dp0config\independent-character-secrets.cmd"

if not defined NODE_EXE (
    echo ERROR: Node.js was not found.
    echo.
    echo You may set NODE_EXE before calling start.cmd, for example:
    echo     set "NODE_EXE=C:\full\path\to\node.exe"
    echo     call start.cmd
    echo.
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)

set "AKANE_CHAT_URL="
for /f "delims=" %%U in ('call "%NODE_EXE%" "src\print-chat-url.ts"') do set "AKANE_CHAT_URL=%%U"
rem v0.8.19.168: the server opens the page once it has started (opened here before, the browser showed an error page)
if defined AKANE_CHAT_URL if not defined YAORI_NO_BROWSER set "YAORI_OPEN_URL=%AKANE_CHAT_URL%"
"%NODE_EXE%" --import "./src/console-timestamp.ts" "src\server.ts"
rem v0.8.13.29: an error that ended the program stays on the screen (it is also in data\log\console.txt).
if errorlevel 1 if not defined YAORI_HIDDEN_CONSOLE pause

echo.
echo Akane Chat stopped.
