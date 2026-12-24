@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "YAORI_ROOT=%~dp0.."
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
    exit /b 1
)

"%NODE_EXE%" --import "./src/console-log.ts" launcher.js --shutdown
exit /b %errorlevel%
