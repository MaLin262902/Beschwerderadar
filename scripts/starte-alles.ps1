# Startet n8n, das Dashboard (fertiger Build mit Passwort) und den Internet-Tunnel in EINEM Fenster und zeigt Link und Passwort.
# Aufruf: Doppelklick auf Insight-starten.cmd im Projektordner (VS Code ist nicht noetig).
# Die drei Programme laufen im selben Fenster mit und schreiben ihre Meldungen nach logs\. Wird das Fenster geschlossen, enden sie.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$projekt = Split-Path -Parent $PSScriptRoot
Set-Location $projekt
$Host.UI.RawUI.WindowTitle = 'Honberg Insight'
$logs = Join-Path $projekt 'logs'
$tunnelLog = Join-Path $logs 'tunnel.log'
$cloudflared = Join-Path $projekt 'tools\cloudflared.exe'

# Werte aus .env lesen (ohne Anfuehrungszeichen)
function Lies-Env($name) {
    $zeile = Get-Content (Join-Path $projekt '.env') -Encoding UTF8 | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -Last 1
    if (-not $zeile) { return '' }
    return ($zeile -replace '^[^=]*=', '').Trim().Trim('"').Trim("'")
}

# HTTP-Status einer Adresse (0: nicht erreichbar)
function Hole-Antwort($adresse, $methode = 'GET', $kopf = @{}) {
    try {
        $r = Invoke-WebRequest -Uri $adresse -Method $methode -Headers $kopf -UseBasicParsing -TimeoutSec 8
        return @{ Status = [int]$r.StatusCode; Kopf = $r.Headers }
    } catch {
        if ($_.Exception.Response) { return @{ Status = [int]$_.Exception.Response.StatusCode; Kopf = @{} } }
        return @{ Status = 0; Kopf = @{} }
    }
}

function Warte-Bis($was, $sekunden, [scriptblock]$bedingung, $prozess) {
    Write-Host "  $was " -NoNewline
    $ende = (Get-Date).AddSeconds($sekunden)
    while ((Get-Date) -lt $ende) {
        if (& $bedingung) { Write-Host ' fertig' -ForegroundColor Green; return $true }
        if ($prozess -and $prozess.HasExited) { break }
        Write-Host '.' -NoNewline
        Start-Sleep -Seconds 2
    }
    Write-Host ' fehlgeschlagen' -ForegroundColor Red
    return $false
}

function Starte-Programm($name, $datei, $argumente) {
    return Start-Process -FilePath $datei -ArgumentList $argumente -WorkingDirectory $projekt -NoNewWindow -PassThru `
        -RedirectStandardInput (Join-Path $logs 'leer.txt') `
        -RedirectStandardOutput (Join-Path $logs "$name.log") `
        -RedirectStandardError (Join-Path $logs "$name-fehler.log")
}

function Beende-Baum($id) { cmd /c "taskkill /T /F /PID $id >nul 2>&1" }

# Prozesse einer frueheren Instanz: altes Startfenster, die frueheren drei Fenster, Tunnel, n8n und Dashboard auf ihren Ports
function Suche-AlteInstanz($port) {
    $alle = Get-CimInstance Win32_Process
    # Die eigene Prozesskette (dieses Fenster und seine Vorfahren) bleibt aussen vor.
    $eigene = @()
    $id = $PID
    while ($id -and $eigene -notcontains $id) {
        $eigene += $id
        $id = ($alle | Where-Object { $_.ProcessId -eq $id }).ParentProcessId
    }
    $treffer = @($alle | Where-Object {
        $eigene -notcontains $_.ProcessId -and (
            ($_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*Insight-starten.cmd*') -or
            ($_.Name -eq 'powershell.exe' -and ($_.CommandLine -like '*-File*starte-alles.ps1*' -or $_.CommandLine -like "*WindowTitle = 'Insight: *")) -or
            ($_.Name -eq 'cloudflared.exe' -and $_.CommandLine -like "*$projekt*")
        )
    } | ForEach-Object { $_.ProcessId })
    foreach ($p in @(@{ Port = 5678; Muster = '*n8n*' }, @{ Port = $port; Muster = '*vite*' })) {
        foreach ($c in @(Get-NetTCPConnection -LocalPort $p.Port -State Listen -ErrorAction SilentlyContinue)) {
            $prozess = $alle | Where-Object { $_.ProcessId -eq $c.OwningProcess }
            if ($prozess.CommandLine -like $p.Muster) { $treffer += $prozess.ProcessId }
        }
    }
    return @($treffer | Select-Object -Unique)
}

function Starte-Tunnel($port) {
    if (Test-Path $tunnelLog) { Remove-Item $tunnelLog -Force }
    $script:tunnel = Starte-Programm 'tunnel-ausgabe' $cloudflared @('tunnel', '--no-autoupdate', '--url', "http://localhost:$port", '--logfile', "`"$tunnelLog`"")
    $script:link = $null
    $gefunden = Warte-Bis 'Internet-Link wird erstellt' 90 {
        if (Test-Path $tunnelLog) {
            $m = Select-String -Path $tunnelLog -Pattern 'https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
            if ($m) { $script:link = $m.Matches[0].Value }
        }
        [bool]$script:link
    } $script:tunnel
    if (-not $gefunden) { return }
    # Neue Adressen brauchen ein paar Sekunden. Zu fruehes Fragen merkt sich Windows als "gibt es nicht".
    Start-Sleep -Seconds 6
    [void](Warte-Bis 'Internet-Link wird getestet' 60 {
        Clear-DnsClientCache -ErrorAction SilentlyContinue
        (Hole-Antwort "$($script:link)/").Status -eq 401
    } $script:tunnel)
}

function Zeige-Zugang($port, $passwort) {
    Write-Host ''
    Write-Host '  ==============================================================' -ForegroundColor Cyan
    Write-Host '   HONBERG INSIGHT' -ForegroundColor Cyan
    Write-Host ''
    if ($script:link) {
        Write-Host '   Link:      ' -NoNewline; Write-Host $script:link -ForegroundColor Green
    } else {
        Write-Host '   Link:      kein Internet-Link (siehe logs\tunnel.log)' -ForegroundColor Yellow
    }
    if ($passwort) {
        Write-Host '   Passwort:  ' -NoNewline; Write-Host $passwort -ForegroundColor Green
        Write-Host '              (Benutzername beliebig)' -ForegroundColor DarkGray
    }
    Write-Host ''
    Write-Host "   Dieser PC: http://localhost:$port"
    Write-Host '   n8n:       http://localhost:5678'
    Write-Host '  ==============================================================' -ForegroundColor Cyan
    Write-Host ''
    Write-Host '   [K] Link und Passwort kopieren     [Q] Alles beenden'
    Write-Host '   Fenster offen und PC wach lassen. Schliessen beendet alles.' -ForegroundColor DarkGray
}

$n8n = $null; $dashboard = $null; $script:tunnel = $null; $script:link = $null
try {
    if (-not (Test-Path (Join-Path $projekt '.env'))) { throw 'Die Datei .env fehlt. Bitte .env.example nach .env kopieren und den Gemini-Schluessel eintragen (README).' }
    $port = if ($env:DASHBOARD_PORT) { $env:DASHBOARD_PORT } elseif (Lies-Env 'DASHBOARD_PORT') { Lies-Env 'DASHBOARD_PORT' } else { '5173' }
    $passwort = Lies-Env 'DASHBOARD_PASSWORT'

    Write-Host ''
    Write-Host '  Honberg Insight wird gestartet ...' -ForegroundColor Cyan
    Write-Host ''

    $alt = Suche-AlteInstanz $port
    if ($alt.Count -gt 0) {
        Write-Host '  Honberg Insight laeuft bereits. Neu starten bedeutet: neuer Link, laufende Auswertungen gehen verloren.' -ForegroundColor Yellow
        if ((Read-Host '  Neu starten? (J/N)') -notmatch '^[jJ]') { exit 0 }
        foreach ($id in $alt) { Beende-Baum $id }
        Start-Sleep -Seconds 3
    }
    foreach ($p in 5678, $port) {
        if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p ist von einem anderen Programm belegt. Bitte dieses Programm beenden und neu starten." }
    }

    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    Set-Content -Path (Join-Path $logs 'leer.txt') -Value '' -Encoding Ascii

    if (-not (Test-Path (Join-Path $projekt 'node_modules'))) {
        Write-Host '  Erster Start: Pakete werden installiert ...'
        npm install
    }

    $n8n = Starte-Programm 'n8n' 'cmd.exe' @('/c', 'npm run n8n')
    $bereit = Warte-Bis 'n8n startet' 240 { (Hole-Antwort 'http://127.0.0.1:5678/healthz').Status -eq 200 } $n8n
    if (-not $bereit) { throw 'n8n ist nicht gestartet. Details in logs\n8n-fehler.log und logs\n8n.log.' }

    $dashboard = Starte-Programm 'dashboard' 'cmd.exe' @('/c', 'npm run online')
    $bereit = Warte-Bis 'Dashboard wird gebaut und gestartet' 120 { (Hole-Antwort "http://localhost:$port/").Status -in 200, 401 } $dashboard
    if (-not $bereit) { throw 'Das Dashboard ist nicht gestartet. Details in logs\dashboard-fehler.log und logs\dashboard.log.' }

    $workflow = Warte-Bis 'Workflow wird geprueft' 60 {
        $a = Hole-Antwort 'http://127.0.0.1:5678/webhook/beschwerde-radar' 'OPTIONS' @{ Origin = "http://localhost:$port"; 'Access-Control-Request-Method' = 'POST' }
        $a.Status -eq 204 -and "$($a.Kopf['Access-Control-Allow-Methods'])" -like '*POST*'
    } $n8n
    if (-not $workflow) { Write-Host '  Achtung: Der Workflow ist in n8n nicht veroeffentlicht (README, Schritt "Workflow importieren").' -ForegroundColor Yellow }

    if (-not $passwort) {
        Write-Host '  In .env fehlt DASHBOARD_PASSWORT. Ohne Passwort wird kein Internet-Link geoeffnet.' -ForegroundColor Yellow
    } else {
        if (-not (Test-Path $cloudflared)) {
            New-Item -ItemType Directory -Force -Path (Split-Path $cloudflared) | Out-Null
            Write-Host '  Lade cloudflared (kostenlos, von github.com/cloudflare/cloudflared) ...'
            Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cloudflared -UseBasicParsing
        }
        Starte-Tunnel $port
    }
    Zeige-Zugang $port $passwort

    # Strg+C soll nicht versehentlich alles beenden (zum Beenden gibt es Q).
    [Console]::TreatControlCAsInput = $true
    $gemeldet = @{}
    $naechstePruefung = Get-Date
    while ($true) {
        while ([Console]::KeyAvailable) {
            $taste = [Console]::ReadKey($true).Key
            if ($taste -eq 'Q') { return }
            if ($taste -eq 'K') {
                Set-Clipboard -Value "Link: $($script:link)`r`nPasswort: $passwort (Benutzername beliebig)"
                Write-Host '   Link und Passwort sind in der Zwischenablage.' -ForegroundColor Green
            }
        }
        if ((Get-Date) -ge $naechstePruefung) {
            $naechstePruefung = (Get-Date).AddSeconds(10)
            foreach ($t in @(@{ Name = 'n8n'; Prozess = $n8n }, @{ Name = 'Das Dashboard'; Prozess = $dashboard })) {
                if ($t.Prozess.HasExited -and -not $gemeldet[$t.Name]) {
                    $gemeldet[$t.Name] = $true
                    Write-Host "   Achtung: $($t.Name) wurde beendet. Mit Q schliessen und neu starten. Details in logs\." -ForegroundColor Red
                }
            }
            if ($script:tunnel) {
                $abgerissen = $script:tunnel.HasExited -or ((Test-Path $tunnelLog) -and [bool](Get-Content $tunnelLog -Tail 5 | Select-String 'Tunnel not found'))
                if ($abgerissen) {
                    Write-Host ''
                    Write-Host '   Der Internet-Link ist abgerissen. Ein neuer wird erstellt ...' -ForegroundColor Yellow
                    if (-not $script:tunnel.HasExited) { Beende-Baum $script:tunnel.Id; Start-Sleep -Seconds 2 }
                    Starte-Tunnel $port
                    Zeige-Zugang $port $passwort
                    if (-not $script:link) { $naechstePruefung = (Get-Date).AddSeconds(60) }
                }
            }
        }
        Start-Sleep -Milliseconds 200
    }
} catch {
    Write-Host ''
    Write-Host "  Fehler: $($_.Exception.Message)" -ForegroundColor Red
    Read-Host '  Zum Beenden Enter druecken' | Out-Null
} finally {
    foreach ($p in @($script:tunnel, $dashboard, $n8n)) {
        if ($p -and -not $p.HasExited) { Beende-Baum $p.Id }
    }
}
