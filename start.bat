@echo off
title Lumina Local AI Assistant Baslatici
echo ==========================================
echo Lumina Local AI Assistant Baslatiliyor...
echo ==========================================

echo [1/3] Backend (Yapay Zeka Sunucusu) baslatiliyor...
start "Lumina Backend Sunucusu" cmd /k "call run_genesis.bat"

echo [2/3] Frontend (Kullanici Arayuzu) baslatiliyor...
start "Lumina Kullanici Arayuzu" cmd /k "cd frontend && npm run dev"

echo [3/3] Tarayici hazirlaniyor... Lutfen bekleyin...
timeout /t 8 /nobreak >nul
start http://localhost:3000

echo.
echo Islem tamamlandi!
echo Not: Calisan siyah komut pencerelerini (Lumina Backend ve Lumina Frontend) kapatmayin.
echo Eger sistemi durdurmak isterseniz o pencereleri kapatabilirsiniz.
echo.
pause
