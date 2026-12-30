@echo off
rem Packed as "Start Meridian.cmd" at the top of the ZIP, with Windows line endings.
setlocal
title Meridian
cd /d "%~dp0"
if not exist "scripts\desktop\start.js" goto unpack
set "runtime=%~dp0node.exe"
if exist "%runtime%" goto run
set "runtime=node.exe"
where node.exe >nul 2>nul
if errorlevel 1 goto nonode

:run
"%runtime%" "scripts\desktop\start.js"
if "%errorlevel%"=="0" exit /b 0
if "%errorlevel%"=="2" goto problem
echo.
echo Meridian stopped unexpectedly (code %errorlevel%). It starts again in 15 seconds.
echo Close this window to stop it.
ping -n 16 127.0.0.1 >nul
goto run

:unpack
echo Files are missing. Right-click the ZIP file, choose "Extract All",
echo then open "Start Meridian.cmd" in the extracted folder.
goto problem

:nonode
echo Node.js was not found. Either put node.exe next to "Start Meridian.cmd",
echo or install Node.js 24 LTS from https://nodejs.org and try again.

:problem
echo.
pause
exit /b 1
