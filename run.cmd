@echo off
rem Runs an npm script using the portable Node.js in .tools when Node.js is not
rem installed on this computer. Examples:
rem     run            starts the development server (same as: run dev)
rem     run build      builds the site into dist\
rem     run test       runs the test suites
rem     run typecheck  checks the TypeScript
rem     run backend:build  writes backend\dist\Code.gs for Google Apps Script
setlocal
for /d %%D in ("%~dp0.tools\node-v*") do if exist "%%D\node.exe" set "PATH=%%D;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install it from https://nodejs.org or restore the .tools folder.
  exit /b 1
)
if "%~1"=="" (
  call npm run dev
) else (
  call npm run %*
)
