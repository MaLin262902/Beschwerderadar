# Startet n8n, das Dashboard (fertiger Build mit Passwort) und den Internet-Tunnel in drei eigenen Fenstern.
# Aufruf: Doppelklick auf Insight-starten.cmd im Projektordner (VS Code ist nicht nötig).
$ErrorActionPreference = 'Stop'
$projekt = Split-Path -Parent $PSScriptRoot
Set-Location $projekt

if (-not (Test-Path (Join-Path $projekt 'node_modules'))) {
    Write-Host 'Erster Start: installiere die Pakete (npm install) ...'
    npm install
}
if (-not (Test-Path (Join-Path $projekt '.env'))) {
    Write-Host 'Die Datei .env fehlt. Bitte .env.example nach .env kopieren und den Gemini-Schluessel eintragen (README).' -ForegroundColor Yellow
    Read-Host 'Zum Beenden Enter druecken'
    exit 1
}

function Neues-Fenster($titel, $befehl) {
    $kommando = "`$Host.UI.RawUI.WindowTitle = '$titel'; Set-Location '$projekt'; $befehl"
    Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-Command', $kommando
}

Write-Host 'Starte n8n, Dashboard und Tunnel in eigenen Fenstern ...'
Neues-Fenster 'Insight: n8n' 'npm run n8n'
Start-Sleep -Seconds 2
Neues-Fenster 'Insight: Dashboard' 'npm run online'
Start-Sleep -Seconds 8
Neues-Fenster 'Insight: Tunnel' 'npm run tunnel'
Write-Host ''
Write-Host 'Fertig. Die Internetadresse (https://....trycloudflare.com) steht im Fenster "Insight: Tunnel", das Passwort in der Datei .env (DASHBOARD_PASSWORT).'
Write-Host 'Lokal: http://localhost:5173 (oder der Port aus DASHBOARD_PORT). Zum Beenden die drei Fenster schliessen.'
