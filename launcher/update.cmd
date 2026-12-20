@echo off
setlocal EnableExtensions
cd /d "%~dp0"
rem v0.8.19.225: the update Akane Chat starts (the update icon of the menu, and [Yaori update] of the first-run Settings page):
rem update.js. What to update comes in YAORI_UPDATE_DOWNLOAD / YAORI_UPDATE_TARGET (and YAORI_UPDATE_BACK).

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

"%NODE_EXE%" --import "./src/console-log.ts" update.js
exit /b %errorlevel%
