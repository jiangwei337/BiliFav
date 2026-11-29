@echo off
title Bilibili Favorites Downloader
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python not found. Install Python 3 and tick "Add python.exe to PATH".
    pause
    exit /b 1
)

python bili_fav_menu.py
if errorlevel 1 pause
