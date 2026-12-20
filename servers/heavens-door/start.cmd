@echo off
setlocal EnableExtensions
cd /d "%~dp0"

if defined NODE_EXE goto node_found
where node.exe >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"

:node_found
if not defined NODE_EXE (
    echo ERROR: Node.js was not found.
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)

if not exist ".env" copy /y ".env.example" ".env" >nul
set "HEAVENS_DOOR_URL="
for /f "delims=" %%U in ('call "%NODE_EXE%" "src\print-heavens-door-url.ts"') do set "HEAVENS_DOOR_URL=%%U"
rem v0.8.19.168: the server opens the page once it has started (opened here before, the browser showed an error page)
if defined HEAVENS_DOOR_URL if not defined YAORI_NO_BROWSER set "YAORI_OPEN_URL=%HEAVENS_DOOR_URL%"
"%NODE_EXE%" --import "./src/console-log.ts" --env-file=".env" "src\server.ts"
rem v0.8.13.29: an error that ended the program stays on the screen (it is also in data\log\console.txt).
if errorlevel 1 if not defined YAORI_HIDDEN_CONSOLE pause

echo.
echo Heaven's Door stopped.
