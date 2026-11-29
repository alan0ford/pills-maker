@echo off
rem Pills Maker - double click to start (needs Python 3.7 or later)
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 not found. Install it from https://www.python.org/downloads/
  echo and tick "Add python.exe to PATH" in the first screen.
  pause
  exit /b 1
)
python -m pills.server %*
if errorlevel 1 pause
