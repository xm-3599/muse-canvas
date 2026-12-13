@echo off
setlocal
cd /d "%~dp0"
where python.exe >nul 2>nul
if errorlevel 1 goto trylauncher
python.exe serve.py
if errorlevel 1 pause
exit /b
:trylauncher
where py.exe >nul 2>nul
if errorlevel 1 goto missing
py.exe -3 serve.py
if errorlevel 1 pause
exit /b
:missing
echo Python 3.9 or newer is needed for the local connector. You can open index.html without Python.
pause

