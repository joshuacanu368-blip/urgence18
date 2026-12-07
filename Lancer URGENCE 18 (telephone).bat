@echo off
chcp 65001 >nul
title URGENCE 18 - acces telephone
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe. Telechargez-le gratuitement sur https://nodejs.org puis relancez ce fichier.
  pause
  exit /b 1
)
echo.
echo  Le telephone doit etre connecte au MEME Wi-Fi que ce PC.
echo  Si Windows demande l'autorisation du pare-feu pour Node.js, acceptez "Reseaux prives".
echo  L'adresse a ouvrir sur le telephone s'affiche ci-dessous.
set U18_HOST=0.0.0.0
start "" http://localhost:3018
node server\server.js
pause
