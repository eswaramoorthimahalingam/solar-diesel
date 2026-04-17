@echo off
cd /d "%~dp0"
echo.
echo Solar-Diesel Pump Dispatch local prototype
echo.
echo Opening http://localhost:8000/
echo Keep this window open while testing. Press Ctrl+C to stop.
echo.
start "" "http://localhost:8000/"
python -m http.server 8000 --bind 127.0.0.1
pause
