@echo off
echo =======================================
echo Lumina Cloud - Backend Baslatiliyor...
echo =======================================

IF NOT EXIST ".venv" (
    echo [1/3] Sanal ortam venv olusturuluyor...
    python -m venv .venv
)

echo [2/3] Sanal ortam aktif ediliyor ve gereksinimler kontrol ediliyor...
call .\.venv\Scripts\activate.bat
pip install -r requirements.txt

echo [3/3] Sunucu baslatiliyor...
python app.py
pause
