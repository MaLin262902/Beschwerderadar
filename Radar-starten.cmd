@echo off
rem Startet n8n, das Dashboard und den Tunnel (siehe README, "Mit einem Doppelklick starten").
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\starte-alles.ps1"
