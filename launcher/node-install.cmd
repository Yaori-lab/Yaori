@echo off
rem Yaori (Windows): puts Node.js inside the Yaori folder when start-all finds none it can run on (or the one inside is older
rem than node-runtime.txt says). With the user's consent at the console, the official file of node-runtime.txt is downloaded
rem from nodejs.org with Windows' own curl.exe, checked against the SHA-256 written there (certutil), and unpacked with
rem Windows' own tar.exe into servers\local\node\v<version>\; the other versions there are kept until Yaori started on it
rem (start-all, A58-01). Nothing is put there
rem on a refusal, without a console to answer, or when the file is not the one written there. Same as node-install.sh on
rem Linux. Exit code 0: the Node.js is in place.
rem T266: node-install.cmd pc|inside <the version in use>: a Node.js Yaori can run on is there already (this PC's, older than
rem node-version.js recommends, or the one inside, older than node-runtime.txt); it is asked about first, and on a refusal or
rem without a console start-all goes on with it.
setlocal EnableExtensions
cd /d "%~dp0"
call node.cmd version
set "VERSION=%YAORI_NODE_VERSION%"
set "SYSTEM=win-x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "SYSTEM=win-arm64"
if /i not "%PROCESSOR_ARCHITECTURE%"=="ARM64" if /i not "%PROCESSOR_ARCHITECTURE%"=="AMD64" if /i not "%PROCESSOR_ARCHITEW6432%"=="AMD64" set "SYSTEM=win-%PROCESSOR_ARCHITECTURE%"
set "FILE="
for /f "usebackq tokens=2,3" %%A in (`findstr /b /c:"%SYSTEM% " node-runtime.txt`) do (
    set "FILE=%%A"
    set "SHA256=%%B"
)
set "MANUAL=Install Node.js %VERSION% or later from https://nodejs.org/, or set NODE_EXE to the full path of node.exe, and run start-all.cmd again."
if not defined FILE (
    echo ERROR: Yaori cannot download Node.js for this system: %SYSTEM%.
    echo %MANUAL%
    exit /b 1
)
set "URL=https://nodejs.org/dist/v%VERSION%/%FILE%"

set "IN_USE=%~2"
if /i "%~1"=="pc" (
    set "MANUAL=Yaori goes on with Node.js %IN_USE%. Please update it from https://nodejs.org/, or answer y here next time."
    echo The Node.js of this PC ^(%IN_USE%^) is older than Yaori recommends: older versions have known vulnerabilities.
)
if /i "%~1"=="inside" (
    set "MANUAL=Yaori goes on with Node.js %IN_USE% inside this folder."
    echo The Node.js inside this Yaori folder ^(%IN_USE%^) is older than this Yaori's ^(%VERSION%^).
)
rem with a Node.js to go on with, nothing is asked where no one can answer
if defined IN_USE if defined YAORI_HIDDEN_CONSOLE exit /b 1
echo Yaori runs on Node.js. It can download Node.js %VERSION% into this Yaori folder and run on it: servers\local\node
echo     from: %URL%
echo     license: %YAORI_NODE_LICENSE%
rem T305: agreed to already, in the same window as Yaori's license (start-all, license.cmd node)
if defined YAORI_NODE_AGREED goto agreed
if defined YAORI_HIDDEN_CONSOLE (
    echo There is no console to answer at, so nothing was downloaded. %MANUAL%
    exit /b 1
)
set "ANSWER="
set /p "ANSWER=Do you agree to the license and download it? [y/N] "
if /i not "%ANSWER:~0,1%"=="y" (
    echo Nothing was downloaded. %MANUAL%
    exit /b 1
)

:agreed
set "PLACE=%YAORI_NODE_PLACE%"
set "WORK=%PLACE%\.download-v%VERSION%"
if exist "%WORK%" rd /s /q "%WORK%"
mkdir "%WORK%" || exit /b 1
echo Downloading %FILE% ...
"%SystemRoot%\System32\curl.exe" -fL --proto =https --tlsv1.2 -o "%WORK%\%FILE%" "%URL%"
if errorlevel 1 (
    rd /s /q "%WORK%"
    echo ERROR: %URL% could not be downloaded. %MANUAL%
    exit /b 1
)

set "GOT="
for /f "skip=1 delims=" %%H in ('%SystemRoot%\System32\certutil.exe -hashfile "%WORK%\%FILE%" SHA256') do if not defined GOT set "GOT=%%H"
set "GOT=%GOT: =%"
if /i not "%GOT%"=="%SHA256%" (
    rd /s /q "%WORK%"
    echo ERROR: the SHA-256 of %FILE% is %GOT%, not %SHA256% as node-runtime.txt says. It was removed. %MANUAL%
    exit /b 1
)

"%SystemRoot%\System32\tar.exe" -xf "%WORK%\%FILE%" -C "%WORK%"
if errorlevel 1 goto unpack_failed
if not exist "%WORK%\node-v%VERSION%-%SYSTEM%\node.exe" goto unpack_failed
if exist "%PLACE%\v%VERSION%" rd /s /q "%PLACE%\v%VERSION%"
move "%WORK%\node-v%VERSION%-%SYSTEM%" "%PLACE%\v%VERSION%" >nul || goto unpack_failed
rd /s /q "%WORK%"
echo Node.js %VERSION% is in servers\local\node\v%VERSION%.
exit /b 0

:unpack_failed
if exist "%WORK%" rd /s /q "%WORK%"
echo ERROR: %FILE% could not be unpacked. %MANUAL%
exit /b 1
