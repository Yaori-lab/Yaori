@echo off
setlocal EnableExtensions
if "%~1"=="" (
    echo Usage: deploy.cmd "C:\Yaori"
    exit /b 2
)
if not "%~2"=="" (
    echo ERROR: Only the deployment folder path is accepted.
    exit /b 2
)
cd /d "%~dp0"
if not defined NODE_EXE set "NODE_EXE=node.exe"
"%NODE_EXE%" "%~dp0deploy.js" "%~1"
exit /b %errorlevel%
