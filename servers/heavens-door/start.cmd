@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "YAORI_ROOT=%~dp0..\.."
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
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
