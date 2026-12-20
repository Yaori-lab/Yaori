@echo off
setlocal EnableExtensions
call "%~dp0launcher\start-all.cmd" %*
exit /b %errorlevel%
