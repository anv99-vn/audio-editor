@echo off
echo === Building Audio Editor ===
echo.

echo [1/3] Install dependencies...
pip install -r requirements.txt pyinstaller
echo.

echo [2/3] Building exe...
pyinstaller build.spec --clean --noconfirm
echo.

echo [3/3] Verify...
if exist "dist\AudioEditor.exe" (
    echo DONE! Output: dist\AudioEditor.exe
) else (
    echo BUILD FAILED
)
echo.
pause
