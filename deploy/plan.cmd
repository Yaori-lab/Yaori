@echo off
setlocal EnableExtensions
if "%~1"=="" (
    echo Usage: plan.cmd "C:\Yaori"
    exit /b 2
)
if not "%~2"=="" (
    echo ERROR: Only the deployment folder path is accepted.
    exit /b 2
)
cd /d "%~dp0"
set "YAORI_ROOT=%~dp0.."
rem A fresh release has no Node.js inside it: the lookup of the folder being updated comes before the release's own.
if not defined NODE_EXE if exist "%~1\launcher\node.cmd" call "%~1\launcher\node.cmd"
call "%YAORI_ROOT%\launcher\node.cmd"
if errorlevel 1 (
    call "%YAORI_ROOT%\launcher\node.cmd" missing
    exit /b 1
)
"%NODE_EXE%" "%~dp0deploy.js" --dry-run "%~1"
exit /b %errorlevel%
