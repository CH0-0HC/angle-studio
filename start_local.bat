@echo off
rem Angle Studio launcher: starts ComfyUI (if needed) + local web UI, then opens the browser.
setlocal
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
set "COMFY_URL=http://127.0.0.1:8188"
set "APP_URL=http://127.0.0.1:7860"
set "PY=%APP_DIR%\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"

rem Cloud mode (IMAGE_BACKEND=fal): no local ComfyUI or models needed
if /i "%IMAGE_BACKEND%"=="fal" goto comfy_ready

rem --- 1) ComfyUI ---
curl -s -o nul --max-time 2 "%COMFY_URL%/system_stats"
if not errorlevel 1 goto comfy_ready

rem Locate ComfyUI: COMFYUI_DIR env var, sibling folder, or common paths
if defined COMFYUI_DIR set "COMFY_DIR=%COMFYUI_DIR%"
if not defined COMFY_DIR for %%D in ("%APP_DIR%\..\ComfyUI" "%APP_DIR%\ComfyUI" "C:\ComfyUI" "D:\ComfyUI" "E:\ComfyUI" "E:\ComfyUI\ComfyUI" "E:\ComfyUI\ComfyUI\ComfyUI") do (
  if not defined COMFY_DIR if exist "%%~D\main.py" set "COMFY_DIR=%%~D"
)
if not defined COMFY_DIR (
  echo ComfyUI was not found. Install ComfyUI, then set COMFYUI_DIR, e.g.:
  echo    set COMFYUI_DIR=D:\ComfyUI
  echo Or use the cloud backend ^(no local GPU or models needed^):
  echo    set IMAGE_BACKEND=fal
  echo    set FAL_KEY=your_fal_key
  echo and run this script again.
  pause
  exit /b 1
)

set "COMFY_PY=python"
if exist "%COMFY_DIR%\.venv\Scripts\python.exe" set "COMFY_PY=%COMFY_DIR%\.venv\Scripts\python.exe"
echo Starting ComfyUI from %COMFY_DIR% ...
start "ComfyUI" /min /d "%COMFY_DIR%" cmd /k ""%COMFY_PY%" main.py --listen 127.0.0.1 --port 8188"
set /a n=0
:wait_comfy
ping -n 3 127.0.0.1 >nul
curl -s -o nul --max-time 2 "%COMFY_URL%/system_stats"
if not errorlevel 1 goto comfy_ready
set /a n+=1
if %n% lss 45 goto wait_comfy
echo ComfyUI did not start within 90s - check the "ComfyUI" window.
pause
exit /b 1

:comfy_ready
rem --- 2) Angle Studio web UI ---
curl -s -o nul --max-time 2 "%APP_URL%/"
if not errorlevel 1 goto app_ready
if not exist "%APP_DIR%\server.py" (
  echo server.py not found next to this script.
  pause
  exit /b 1
)
echo Starting Angle Studio...
start "AngleStudio" /min /d "%APP_DIR%" cmd /k ""%PY%" server.py"
set /a n=0
:wait_app
ping -n 2 127.0.0.1 >nul
curl -s -o nul --max-time 2 "%APP_URL%/"
if not errorlevel 1 goto app_ready
set /a n+=1
if %n% lss 40 goto wait_app
echo Angle Studio did not start within 40s - check the "AngleStudio" window.
pause
exit /b 1

:app_ready
start "" "%APP_URL%"
endlocal
