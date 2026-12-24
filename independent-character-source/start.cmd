@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "YAORI_ROOT=%~dp0..\.."
if not exist "%YAORI_ROOT%\launcher\node.cmd" set "YAORI_ROOT=%~dp0.."
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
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
