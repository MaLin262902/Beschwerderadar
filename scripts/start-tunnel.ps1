# Macht das Dashboard über eine kostenlose Internetadresse erreichbar (Cloudflare Quick Tunnel). Aufruf: npm run tunnel
# Voraussetzung: "npm run online" läuft in einem anderen Fenster. Die Adresse ändert sich bei jedem Start des Tunnels.
$ErrorActionPreference = 'Stop'
$projekt = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $projekt 'tools\cloudflared.exe'

if (-not (Test-Path $exe)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $exe) | Out-Null
    Write-Host 'Lade cloudflared (kostenlos, von github.com/cloudflare/cloudflared) ...'
    Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $exe
}

Write-Host 'Starte den Tunnel. Die Adresse (https://....trycloudflare.com) steht gleich in den Meldungen unten.'
Write-Host 'Das Passwort steht in der Datei .env bei DASHBOARD_PASSWORT. Zum Beenden Strg+C.'
$port = if ($env:DASHBOARD_PORT) { $env:DASHBOARD_PORT } else { '5173' }
& $exe tunnel --url "http://localhost:$port"
