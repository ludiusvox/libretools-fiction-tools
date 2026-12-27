@echo off
setlocal
cd /d "%~dp0"

set "REPO_URL=https://github.com/ludiusvox/libretools-fiction-tools/archive/refs/heads/main.zip"
set "INSTALL_DIR=%LOCALAPPDATA%\FictionTools"
set "STAGE=%INSTALL_DIR%\stage"
set "APP_DIR=%INSTALL_DIR%\app"
set "ZIP=%TEMP%\FictionStudio-main.zip"

echo ============================================
echo   Fiction Studio - Windows installer
echo ============================================
echo.

where pythonw >nul 2>nul
if errorlevel 1 (
  echo Python 3.10+ was not found, or pythonw is not on PATH.
  echo Install Python from https://www.python.org/downloads/ and check
  echo "Add python.exe to PATH", then run this installer again.
  pause
  exit /b 1
)

where curl.exe >nul 2>nul
if errorlevel 1 (
  echo curl.exe was not found. Windows 10/11 includes it; on older systems
  echo use the manual ZIP installation instead.
  pause
  exit /b 1
)

if exist "%APP_DIR%" (
  echo Close any open Fiction Studio window, then press any key to update it.
  pause >nul
  rmdir /s /q "%APP_DIR%" 2>nul
)
if exist "%APP_DIR%" (
  echo Could not remove the old app folder. Close Fiction Studio and run again.
  pause
  exit /b 1
)

echo Downloading the latest version...
curl.exe -L -o "%ZIP%" "%REPO_URL%"
if errorlevel 1 (
  echo Download failed. Check your internet connection and try again.
  pause
  exit /b 1
)

if exist "%STAGE%" rmdir /s /q "%STAGE%"
mkdir "%STAGE%"
powershell -NoProfile -Command "Expand-Archive -Force -Path '%ZIP%' -DestinationPath '%STAGE%'"
if errorlevel 1 (
  echo Could not extract the downloaded archive.
  pause
  exit /b 1
)

set "SOURCE_DIR=%STAGE%\libretools-fiction-tools-main\fictiontools"
if not exist "%SOURCE_DIR%\server.py" (
  echo Unexpected layout in the downloaded archive.
  pause
  exit /b 1
)

echo Installing to %APP_DIR% ...
xcopy /E /I /Y "%SOURCE_DIR%" "%APP_DIR%" >nul
if errorlevel 1 (
  echo Could not copy the files to %APP_DIR%.
  pause
  exit /b 1
)

rmdir /s /q "%STAGE%" 2>nul
del "%ZIP%" >nul 2>nul

REM Desktop shortcut (failure here is non-fatal)
powershell -NoProfile -Command "$ds=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut($ds + '\Fiction Studio.lnk'); $s.TargetPath='%APP_DIR%\launch_fictiontools.bat'; $s.Save()" >nul 2>nul

echo.
echo Fiction Studio is installed in %APP_DIR%
echo Starting it now...
start "" "%APP_DIR%\launch_fictiontools.bat"
echo.
echo Done. If Fiction Studio was already open, close it and launch it again
echo from the Desktop shortcut so the updated files are used.
pause