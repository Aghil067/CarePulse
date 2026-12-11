@echo off
setlocal
cd /d "%~dp0"
if not defined WHISPER_MODEL_PATH if exist "%~dp0ai-service\models\whisper-small\model.bin" set "WHISPER_MODEL_PATH=%~dp0ai-service\models\whisper-small"

where pwsh >nul 2>nul
if %errorlevel%==0 (
  pwsh -NoProfile -File "%~dp0frontend\build-windows.ps1"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0frontend\build-windows.ps1"
)
if errorlevel 1 exit /b 1

start "CarePulse processing" /d "%~dp0ai-service" cmd /k "python -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
start "CarePulse API" /d "%~dp0backend" cmd /k "node src/server.js"
start "CarePulse UI" /d "%~dp0frontend" cmd /k "npm.cmd run preview -- --configLoader native --host 127.0.0.1 --port 5173 --strictPort"
echo Open http://127.0.0.1:5173 after the services report ready.
