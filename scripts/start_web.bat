@echo off
REM Start TrustWise locally: backend API (:5000) + frontend UI/proxy (:5001).
cd /d "%~dp0.."
if "%TRUSTWISE_PYTHON%"=="" (set "PY=python") else (set "PY=%TRUSTWISE_PYTHON%")

start "TrustWise backend" %PY% legacy\app.py

cd frontend
if not exist node_modules call npm ci
echo Open http://localhost:5001  (close the backend window to stop it)
call npm start
