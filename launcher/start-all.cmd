@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem T255: whether there is a Node.js Yaori can run on (none, or one older than 22.18: node-install.cmd puts one inside).
set "YAORI_LICENSE_NODE="
call node.cmd
if errorlevel 1 set "YAORI_LICENSE_NODE=node"
if not defined YAORI_LICENSE_NODE "%NODE_EXE%" node-version.js --runnable
if errorlevel 1 set "YAORI_LICENSE_NODE=node"

rem T305: before anything is started, this device's and this user's consent to Yaori's LICENSE (license.cmd, a window); with no
rem Node.js to run on, the license of the Node.js to be downloaded is in the same window, and node-install.cmd does not ask again
rem (only when it was asked now: exit 3).
call license.cmd %YAORI_LICENSE_NODE%
if errorlevel 3 goto agreed_now
if errorlevel 1 goto stopped
goto licensed
:agreed_now
if defined YAORI_LICENSE_NODE set "YAORI_NODE_AGREED=1"
:licensed
rem launcher.js does not check it again (one check a start)
set "YAORI_LICENSE_CHECKED=1"

rem T255: with no such Node.js, or with the one inside the folder older than node-runtime.txt, node-install.cmd offers to put that
rem version inside the folder (servers\local\node); it is used from then on.
rem T266: so does a Node.js of this PC older than node-version.js recommends; refused, Yaori goes on with it (warned, not asked again).
if defined YAORI_LICENSE_NODE goto install
call node.cmd version
if /i "%NODE_EXE%"=="%YAORI_NODE_PINNED%" goto node_ready
rem the one inside the folder (NODE_EXE begins with it) is older than node-runtime.txt; this PC's, older than recommended
set "YAORI_NODE_OLDER=inside"
call set "YAORI_NODE_REST=%%NODE_EXE:%YAORI_NODE_PLACE%\=%%"
if not "%YAORI_NODE_REST%"=="%NODE_EXE%" goto offer_newer
"%NODE_EXE%" node-version.js --usable
if not errorlevel 1 goto node_ready
set "YAORI_NODE_OLDER=pc"
rem the newer one is inside already, and NODE_EXE names an older one: said, not downloaded again
if not exist "%YAORI_NODE_PINNED%" goto offer_newer
echo NODE_EXE (%NODE_EXE%) is older than Yaori recommends. Node.js %YAORI_NODE_VERSION% is inside this Yaori folder: remove NODE_EXE to run on it.
set "YAORI_NODE_KEPT=1"
goto node_ready
:offer_newer
for /f "delims=" %%V in ('"%NODE_EXE%" --version') do set "YAORI_NODE_IN_USE=%%V"
rem When the newer one is refused, the one in use goes on.
call node-install.cmd %YAORI_NODE_OLDER% %YAORI_NODE_IN_USE%
if errorlevel 1 (
    set "YAORI_NODE_KEPT=1"
    goto node_ready
)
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
rem T266: once Yaori started on the Node.js of node-runtime.txt inside the folder, node-settled.js removes the other versions there
rem when its chat answers on it (A58-01, A582-01: not before, so a Node.js Yaori does not run on loses none)
if "%YAORI_EXIT%"=="0" if /i "%NODE_EXE%"=="%YAORI_NODE_PINNED%" "%NODE_EXE%" node-settled.js
rem v0.8.13.29: an error that ended the launcher stays on the screen (it is also in launcher\data\log\console.txt).
if not "%YAORI_EXIT%"=="0" if not defined YAORI_HIDDEN_CONSOLE pause
exit /b %YAORI_EXIT%

:stopped
if not defined YAORI_HIDDEN_CONSOLE pause
exit /b 1
