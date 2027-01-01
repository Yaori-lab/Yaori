@echo off
rem Yaori (Windows): runs license.ps1, the one place that asks for and records the consent to Yaori's LICENSE (T305).
rem Same as license.sh on Linux and macOS. Arguments: none, node, newer, or check (see license.ps1). Exit code: license.ps1's.
rem node.cmd version: the version of Node.js and its license (YAORI_NODE_VERSION, YAORI_NODE_LICENSE), for the window
call "%~dp0node.cmd" version
powershell.exe -NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0license.ps1" %*
exit /b %errorlevel%
