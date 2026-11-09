# Startet n8n lokal mit den Einstellungen aus .env. Aufruf: npm run n8n
$ErrorActionPreference = 'Stop'
$projekt = Split-Path -Parent $PSScriptRoot
Set-Location $projekt

$envDatei = Join-Path $projekt '.env'
if (-not (Test-Path $envDatei)) {
    Write-Host 'Hinweis: .env fehlt. Kopiere .env.example nach .env und trage den Gemini-Schluessel ein.' -ForegroundColor Yellow
} else {
    foreach ($zeile in Get-Content $envDatei -Encoding UTF8) {
        if ($zeile -match '^\s*#' -or $zeile -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') { continue }
        $wert = $Matches[2].Trim('"').Trim("'")
        if ($wert -ne '') { Set-Item -Path "Env:$($Matches[1])" -Value $wert }
    }
}

$protokolle = Join-Path $projekt 'protokolle'
New-Item -ItemType Directory -Force -Path $protokolle | Out-Null

# Der Workflow liest Schluessel und Pfade aus der Umgebung ($env) und schreibt Protokolle in diesen Ordner.
$env:N8N_BLOCK_ENV_ACCESS_IN_NODE = 'false'
$env:PROTOKOLL_ORDNER = ($protokolle -replace '\', '/')
$env:N8N_RESTRICT_FILE_ACCESS_TO = $protokolle
$env:N8N_DIAGNOSTICS_ENABLED = 'false'
$env:N8N_VERSION_NOTIFICATIONS_ENABLED = 'false'
$env:N8N_PERSONALIZATION_ENABLED = 'false'
$env:N8N_HIRING_BANNER_ENABLED = 'false'
$env:N8N_PORT = '5678'
$env:N8N_LISTEN_ADDRESS = '127.0.0.1'

# Getestete Version. Eine neuere Version funktioniert vermutlich auch, ist aber nicht geprueft.
$n8nVersion = '2.22.6'
Write-Host "Starte n8n $n8nVersion auf http://127.0.0.1:5678 (erster Start dauert, npx laedt n8n) ..."
npx --yes "n8n@$n8nVersion" start
