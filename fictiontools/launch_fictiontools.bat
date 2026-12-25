@echo off
setlocal
cd /d "%~dp0"

REM --- Fiction Studio launcher (fictiontools branch) ---
REM Starts the local server (hidden) and opens the app window.

where pythonw >nul 2>nul
if errorlevel 1 (
  echo pythonw was not found on PATH. Install Python 3 or add it to PATH.
  pause
  exit /b 1
)

REM If a server is already running it exits immediately; the port file stays valid.
start "" pythonw "%~dp0server.py"

set "PORTFILE=%USERPROFILE%\Documents\FictionTools\data\server_port.txt"
set /a tries=0

:wait
timeout /t 1 /nobreak >nul
if exist "%PORTFILE%" goto open
set /a tries+=1
if %tries% lss 15 goto wait
echo The server did not start in time. Check that port 8765-8784 is free.
pause
exit /b 1

:open
set /p APPPORT=<"%PORTFILE%"
REM Prefer an Edge app window (chromeless, feels like a desktop app); fall back to default browser.
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" --app=http://127.0.0.1:%APPPORT%
) else (
  start "" "http://127.0.0.1:%APPPORT%"
)
exit /b 0