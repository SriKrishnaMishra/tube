@echo off
title DevTube - Local + Cloudflare Tunnel Launcher
color 0b
echo ======================================================================
echo           STARTING DEVTUBE PLATFORM + CLOUDFLARE TUNNEL
echo ======================================================================
echo.

cd /d "%~dp0"

echo [0/4] Clearing any stale processes on ports 3000 and 8000...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8000 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1

echo [1/4] Starting AI ^& Real-Time Backend API (Port 8000)...
start "DevTube Backend" /min cmd /c "python scripts/realtime_server.py || pause"

echo [2/4] Starting Frontend Web Server (Port 3000)...
start "DevTube Frontend" /min cmd /c "npm run dev || pause"

echo Waiting for local servers to become ready...
powershell -NoProfile -Command "for ($i=0; $i -lt 25; $i++) { try { $b = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 2; $f = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/' -UseBasicParsing -TimeoutSec 2; if ($b.StatusCode -eq 200 -and $f.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 0"

echo [3/4] Starting Cloudflare Tunnel for Phone ^& Remote Access...
if exist "cloudflared.exe" (
    start "DevTube Cloudflare Tunnel" cmd /k "echo Waiting for your public HTTPS link... & cloudflared.exe tunnel --url http://127.0.0.1:3000 --http-host-header localhost:3000"
) else (
    echo [!] cloudflared.exe not found in workspace. Skipping remote tunnel.
)

timeout /t 2 /nobreak >nul

echo [4/4] Opening Dedicated Desktop App Window...
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:3000 --window-size=1280,820
) else if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://localhost:3000 --window-size=1280,820
) else (
    start http://localhost:3000
)

echo.
echo ======================================================================
echo  DevTube is now running!
echo  - Local PC App:   http://localhost:3000
echo  - Backend API:    http://127.0.0.1:8000/api/health
echo  - Same Wi-Fi:     Open "Install App" inside DevTube for your live IP QR
echo  - Phone / Remote: Check the "DevTube Cloudflare Tunnel" window for
echo                    your live https://*.trycloudflare.com URL!
echo ======================================================================
pause
