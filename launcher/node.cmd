@echo off
rem Yaori (Windows): the one place that finds the Node.js the programs run on. Every script that runs Node.js calls it:
rem     call "<the Yaori folder>\launcher\node.cmd"            sets NODE_EXE (exit code 1 when there is none; it says nothing)
rem     call "<the Yaori folder>\launcher\node.cmd" missing    then says how to get one
rem     call "<the Yaori folder>\launcher\node.cmd" version    sets YAORI_NODE_VERSION, the version start-all downloads (node-runtime.txt),
rem         YAORI_NODE_PLACE, the folder it puts Node.js in (servers\local\node, a full path), and YAORI_NODE_PINNED, its node.exe there
rem The order: NODE_EXE when it is set already (also the one start-all passes to what it starts), the Node.js inside the
rem folder (servers\local\node\v<version>\: the version of node-runtime.txt first; start-all puts it there when this PC has
rem none), the node.exe of PATH, Program Files, LocalAppData. Same as node.sh on Linux.
rem     call "<the Yaori folder>\launcher\node.cmd" tidy       T266: removes the other versions in servers\local\node (start-all,
rem         once Yaori started on the version of node-runtime.txt: A58-01, not before, so a Node.js that does not start loses none)
if "%~1"=="missing" goto missing
if "%~1"=="tidy" goto tidy
if "%~1"=="version" goto version
if defined NODE_EXE exit /b 0
call :version
if exist "%YAORI_NODE_PINNED%" set "NODE_EXE=%YAORI_NODE_PINNED%"
if defined NODE_EXE exit /b 0
for /d %%D in ("%YAORI_NODE_PLACE%\v*") do if exist "%%~fD\node.exe" set "NODE_EXE=%%~fD\node.exe"
if defined NODE_EXE exit /b 0
where node.exe >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if defined NODE_EXE exit /b 0
exit /b 1

:version
set "YAORI_NODE_VERSION="
for /f "usebackq tokens=2" %%V in (`findstr /b /c:"version " "%~dp0node-runtime.txt"`) do set "YAORI_NODE_VERSION=%%V"
for %%P in ("%~dp0..\servers\local\node") do set "YAORI_NODE_PLACE=%%~fP"
set "YAORI_NODE_PINNED=%YAORI_NODE_PLACE%\v%YAORI_NODE_VERSION%\node.exe"
exit /b 0

:tidy
call :version
for /d %%D in ("%YAORI_NODE_PLACE%\v*") do if /i not "%%~nxD"=="v%YAORI_NODE_VERSION%" rd /s /q "%%~fD" 2>nul
exit /b 0

:missing
echo ERROR: Node.js was not found.
echo Run start-all.cmd once ^(it offers to download Node.js into servers\local\node^), install Node.js from https://nodejs.org/,
echo or set NODE_EXE to the full path of node.exe, for example: set "NODE_EXE=C:\full\path\to\node.exe"
exit /b 1
