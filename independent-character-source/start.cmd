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
    echo.
    echo You may set NODE_EXE before calling start.cmd, for example:
    echo     set "NODE_EXE=C:\full\path\to\node.exe"
    echo     call start.cmd
    echo.
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)

rem API keys are entered from Akane Chat's menu (API keys); this folder's .env is written when the Character is created.
if not exist ".env" (
    echo ERROR: .env was not found in this Character folder.
    echo Create Characters with Gold Experience: "+ Add" under Characters in Akane Chat, or "+ Create" in Heaven's Door.
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)

if not exist "src\independent-character-entry.ts" (
    echo ERROR: The Character program entrypoint was not found: src\independent-character-entry.ts
    echo Verify that the src directory is present.
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)

"%NODE_EXE%" --import "./src/console-timestamp.ts" --env-file=".env" "src\independent-character-entry.ts"
rem v0.8.13.29: an error that ended the program stays on the screen (it is also in data\log\console.txt).
if errorlevel 1 if not defined YAORI_HIDDEN_CONSOLE pause

echo.
echo Character stopped.
