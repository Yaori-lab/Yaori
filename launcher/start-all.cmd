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
    exit /b 1
)

rem v0.8.13.64: Node.js 26.13 or later (v0.8.15.130); v0.8.15.131: an older one is warned about and asked about, only one older than 22.18 stops.
"%NODE_EXE%" node-version.js
if errorlevel 1 (
    if not defined YAORI_HIDDEN_CONSOLE pause
    exit /b 1
)
"%NODE_EXE%" --import "./src/console-log.ts" launcher.js
set "YAORI_EXIT=%errorlevel%"
rem v0.8.13.29: an error that ended the launcher stays on the screen (it is also in launcher\data\log\console.txt).
if not "%YAORI_EXIT%"=="0" if not defined YAORI_HIDDEN_CONSOLE pause
exit /b %YAORI_EXIT%
