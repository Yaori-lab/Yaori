@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem T255: whether there is a Node.js Yaori can run on (none, or one older than 22.18: node-install.cmd puts one inside).
rem T323: one that is, but older than node-runtime.txt's: that version is put inside too, unless the user chose [Do not update
rem Node.js] (here or in the update window); Yaori goes on with the one there then, and when it cannot be put inside
rem (node-runtime.js --offer, its exit codes). YAORI_LICENSE_NODE: node (needed), newer (offered) or none.
set "YAORI_LICENSE_NODE="
call node.cmd
if errorlevel 1 set "YAORI_LICENSE_NODE=node"
if not defined YAORI_LICENSE_NODE "%NODE_EXE%" node-version.js --runnable
if errorlevel 1 set "YAORI_LICENSE_NODE=node"
call node.cmd version
if defined YAORI_LICENSE_NODE goto license
if /i "%NODE_EXE%"=="%YAORI_NODE_PINNED%" goto license
"%NODE_EXE%" node-runtime.js --offer
set "YAORI_NODE_OFFER=%errorlevel%"
if "%YAORI_NODE_OFFER%"=="0" goto license
if "%YAORI_NODE_OFFER%"=="10" set "YAORI_LICENSE_NODE=newer"
if "%YAORI_NODE_OFFER%"=="10" goto license
set "YAORI_NODE_KEPT=1"
if "%YAORI_NODE_OFFER%"=="12" goto license
rem the newer one is inside already, and NODE_EXE names an older one: said, not downloaded again
if not "%YAORI_NODE_OFFER%"=="11" goto stopped
echo NODE_EXE (%NODE_EXE%) is older than the Node.js this Yaori was tested on. Node.js %YAORI_NODE_VERSION% is inside this Yaori folder: remove NODE_EXE to run on it.

:license
rem T305: before anything is started, this device's and this user's consent to Yaori's LICENSE (license.cmd, a window); with a
rem Node.js to be downloaded, its license is in the same window, and node-install.cmd does not ask again (only when it was asked
rem now: exit 3; T323: 4, Yaori's agreed to and the newer Node.js not taken).
call license.cmd %YAORI_LICENSE_NODE%
if errorlevel 4 goto keep_node
if errorlevel 3 goto agreed_now
if errorlevel 1 goto stopped
goto licensed
:agreed_now
if defined YAORI_LICENSE_NODE set "YAORI_NODE_AGREED=1"
:licensed
rem T255: node-install.cmd puts the version of node-runtime.txt inside the folder (servers\local\node); it is used from then on.
rem T323: a newer one that is not taken (3) is not offered again; one that could not be put inside (no network) is at the next start.
if not defined YAORI_LICENSE_NODE goto node_ready
if "%YAORI_LICENSE_NODE%"=="node" goto install
for /f "delims=" %%V in ('"%NODE_EXE%" --version') do set "YAORI_NODE_IN_USE=%%V"
call node-install.cmd newer %YAORI_NODE_IN_USE%
if errorlevel 3 goto keep_node
if errorlevel 1 (
    set "YAORI_NODE_KEPT=1"
    goto node_ready
)
set "NODE_EXE="
call node.cmd
goto node_ready

:keep_node
"%NODE_EXE%" node-runtime.js --keep
set "YAORI_NODE_KEPT=1"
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
rem launcher.js does not check the license again (one check a start)
set "YAORI_LICENSE_CHECKED=1"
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
