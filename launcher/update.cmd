@echo off
setlocal EnableExtensions
cd /d "%~dp0"
rem v0.8.19.225: the update Akane Chat starts (the update icon of the menu, and [Yaori update] of the first-run Settings page):
rem update.js. What to update comes in YAORI_UPDATE_DOWNLOAD / YAORI_UPDATE_TARGET / YAORI_UPDATE_NODE (and YAORI_UPDATE_BACK).

set "YAORI_ROOT=%~dp0.."
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
    exit /b 1
)

"%NODE_EXE%" --import "./src/console-log.ts" update.js
exit /b %errorlevel%
