@echo off
rem Startet n8n, Dashboard und Tunnel in einem Fenster und zeigt Link und Passwort (siehe README, "Mit einem Doppelklick starten").
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\starte-alles.ps1"
if errorlevel 1 pause
