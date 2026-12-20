@echo off
setlocal EnableExtensions
call "%~dp0launcher\stop-all.cmd" %*
exit /b %errorlevel%
