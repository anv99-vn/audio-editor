@echo off
chcp 65001 >nul
echo === Audio Editor ===
echo.

if not exist "C:\Users\VNa\scoop\apps\ffmpeg\current\bin\ffmpeg.exe" (
    if not exist "C:\ProgramData\chocolatey\lib\ffmpeg" (
        echo [WARN] ffmpeg not detected. Install it or audio won't work.
        echo.
    )
)

echo [1/2] Install dependencies...
pip install -r requirements.txt -q 2>nul
echo.

echo [2/2] Starting server...
echo Open: http://127.0.0.1:5000
echo Close this window to stop.
echo.
python app.py
pause
