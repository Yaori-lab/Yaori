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

"%NODE_EXE%" --import "./src/console-log.ts" launcher.js --shutdown
exit /b %errorlevel%
