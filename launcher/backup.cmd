@echo off
setlocal EnableExtensions
cd /d "%~dp0"
rem v0.8.19.112: the backup Akane Chat starts (Settings, Backup): backup.js

set "YAORI_ROOT=%~dp0.."
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
    exit /b 1
)

"%NODE_EXE%" --import "./src/console-log.ts" backup.js
exit /b %errorlevel%
