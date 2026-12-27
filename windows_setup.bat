@echo off
setlocal
cd /d "%~dp0"

set "SOURCE_SCRIPT=%~dp0scriptlocatepython.py"
set "SOURCE_DIALOG=%~dp0MyDialog.xdl"
set "LO_PROFILE=%APPDATA%\LibreOffice\4\user"
set "DEST_DIR=%LO_PROFILE%\Scripts\python"

echo Installing the Fiction Studio Writer plugin...
echo.

if not exist "%SOURCE_SCRIPT%" (
  echo Error: scriptlocatepython.py was not found next to this file.
  echo Run this script from the folder that contains it.
  pause
  exit /b 1
)

if not exist "%LO_PROFILE%" (
  echo Error: LibreOffice user profile not found at "%LO_PROFILE%".
  echo Install LibreOffice Writer first, then run this script again.
  pause
  exit /b 1
)

if not exist "%DEST_DIR%" mkdir "%DEST_DIR%"

copy /Y "%SOURCE_SCRIPT%" "%DEST_DIR%" >nul
if errorlevel 1 (
  echo Error: could not copy the macro to "%DEST_DIR%".
  pause
  exit /b 1
)

if exist "%SOURCE_DIALOG%" copy /Y "%SOURCE_DIALOG%" "%LO_PROFILE%\MyDialog.xdl" >nul

echo Copied scriptlocatepython.py to:
echo   %DEST_DIR%
if exist "%LO_PROFILE%\MyDialog.xdl" (
  echo Copied MyDialog.xdl to:
  echo   %LO_PROFILE%\MyDialog.xdl
)
echo.
echo Next steps in LibreOffice Writer:
echo   1. Tools ^> Macros ^> Organize Dialogs ^> Libraries ^> Edit ^> File ^> Import Dialog
echo   2. Choose MyDialog.xdl and import it.
echo   3. Tools ^> Macros ^> Organize Macros ^> Python, run scriptlocatepython,
echo      and set its Port field to the Fiction Studio port in
echo      Documents\FictionTools\data\server_port.txt (usually 8765).
echo.
echo Start Fiction Studio first so the macro can reach it.
pause