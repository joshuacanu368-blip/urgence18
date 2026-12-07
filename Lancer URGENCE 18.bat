@echo off
chcp 65001 >nul
title URGENCE 18 - simulateur
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe. Telechargez-le gratuitement sur https://nodejs.org puis relancez ce fichier.
  pause
  exit /b 1
)
start "" http://localhost:3018
node server\server.js
pause
