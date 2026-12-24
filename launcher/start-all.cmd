@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem T255: with no Node.js Yaori can run on (none, or one older than 22.18), or with the one inside the folder older than
rem node-runtime.txt, node-install.cmd offers to put that version inside the folder (servers\local\node); it is used from then on.
call node.cmd
if errorlevel 1 goto install
"%NODE_EXE%" node-version.js --runnable
if errorlevel 1 goto install
call node.cmd version
if exist "%YAORI_NODE_PINNED%" goto node_ready
rem not the one inside the folder (NODE_EXE does not begin with it): nothing is asked
call set "YAORI_NODE_REST=%%NODE_EXE:%YAORI_NODE_PLACE%\=%%"
if "%YAORI_NODE_REST%"=="%NODE_EXE%" goto node_ready
rem The one inside is older: when the newer one is refused, it goes on.
call node-install.cmd
if errorlevel 1 goto node_ready
set "NODE_EXE="
call node.cmd
goto node_ready

:install
call node-install.cmd
if errorlevel 1 goto stopped
set "NODE_EXE="
call node.cmd
if errorlevel 1 (
    call node.cmd missing
    goto stopped
)

:node_ready
rem v0.8.13.64: Node.js 26.13 or later (v0.8.15.130); v0.8.15.131: an older one is warned about and asked about, only one older than 22.18 stops.
"%NODE_EXE%" node-version.js
if errorlevel 1 goto stopped
"%NODE_EXE%" --import "./src/console-log.ts" launcher.js
set "YAORI_EXIT=%errorlevel%"
rem v0.8.13.29: an error that ended the launcher stays on the screen (it is also in launcher\data\log\console.txt).
if not "%YAORI_EXIT%"=="0" if not defined YAORI_HIDDEN_CONSOLE pause
exit /b %YAORI_EXIT%

:stopped
if not defined YAORI_HIDDEN_CONSOLE pause
exit /b 1
