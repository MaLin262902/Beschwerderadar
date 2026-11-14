# Beschwerde-Radar

Beleg 2 „Das Automatisierungsprojekt“, Modul Digitale Intelligenz (M.Sc. Human Factors). Szenario: HMI-Abteilung der fiktiven
Firma Honberg Motors. Fahrerbeschwerden werden heute von Hand gelesen und in Excel einsortiert. Das ist monoton und
uneinheitlich, und Muster fallen spät auf. Das Werkzeug erledigt die Vorarbeit, **ein Mensch gibt die Ergebnisse frei**.

Datenquelle sind echte, öffentliche Beschwerden der US-Behörde NHTSA (Complaints-API). Im Szenario stehen sie stellvertretend
für interne Kundentickets. Alles läuft lokal, gedacht für eine einzelne Live-Vorführung.

```
Dashboard (React)           Vite-Server                       n8n (lokal)
 Neue Beschwerden abrufen ─▶ Proxy /n8n ─────────────────────▶ Workflow
 Fortschritt, Bündel      ◀─ /api/lauf ◀── /api/callback ◀──── "Melden"-Knoten nach jedem Schritt
 Freigabe                 ── /api/freigabe ─▶ resumeUrl ──────▶ Wait-Knoten wartet auf den Menschen
                            cache/ (Zwischenspeicher)  ◀──────── Abruf speichern bzw. lesen
```

## Ablauf des Workflows

1. **Abruf:** Die neuesten 50 Beschwerden zu einem Fahrzeug (Hersteller, Modell, Baujahr) von der NHTSA. Gelingt das, wird der Abruf
   lokal in `cache/` zwischengespeichert. Fällt die NHTSA aus, nutzt der Workflow den letzten Abruf, und das Dashboard zeigt
   deutlich **„Zwischengespeicherte Daten vom …“**.
2. **Einordnung:** Gemini bewertet die Beschwerden in Paketen zu zehn (fünf Aufrufe statt 50, damit die kostenlose Stufe reicht):
   Bedienproblem ja oder nein, Kategorie aus fester Liste, deutsches Problem-Label, deutsche Kurzfassung, Begründung. Jede Antwort
   wird gegen das Schema geprüft. Lässt Gemini eine Beschwerde aus (kommt gelegentlich vor), werden genau diese noch einmal abgefragt.
   **Alles andere Unklare (erfundene Kategorie, Widerspruch, Lücke auch nach der Nachfrage) bricht den Lauf mit klarer Meldung ab. Es wird nichts geraten.**
3. **Bündelung:** Ein weiterer Gemini-Aufruf fasst ähnliche Bedienprobleme zu Gruppen mit gemeinsamem Label zusammen (nur innerhalb einer
   Kategorie; jede Beschwerde muss genau einmal vorkommen, sonst Fehler). Ein Bündel ist Kategorie plus Label. Die Zahl der Beschwerden und die
   davon mit Unfall, Verletzten oder Toten kommen aus den NHTSA-Feldern, nicht von der KI.
4. **Freigabe:** Der Workflow wartet. Im Dashboard bestätigt die Ingenieurin jedes Bündel, ändert die Kategorie oder verwirft es.
5. **Bericht:** Nur freigegebene Bündel kommen in den Bericht (formatiertes HTML-Dokument, im Dashboard als Seite angezeigt, druck- und als PDF speicherbar). Das Protokoll enthält alle Bündel, die Einordnung jeder
   Beschwerde und die Korrekturen des Menschen.

Kategorien: Anzeige fällt aus oder ist unlesbar; Warnung oder Meldung unklar oder fehlt; Bedienung reagiert nicht (Touch, Tasten);
Zustand des Assistenzsystems unklar; Sprachsteuerung und Infotainment; Sonstiges Bedienproblem; Kein Bedienproblem.

## Voraussetzungen und Installation

Windows mit PowerShell, Node.js 22 (getestet mit 22.19), Internet, ein Gemini-Schlüssel aus
[Google AI Studio](https://aistudio.google.com/apikey).

```powershell
npm install
Copy-Item .env.example .env
```

In `.env` den Schlüssel bei `GEMINI_API_KEY=` eintragen (die Datei steht in `.gitignore`; der Schlüssel wird nur von n8n gelesen).
Das Modell steht in `GEMINI_MODEL`, Voreinstellung `gemini-3.5-flash-lite`. Ob die kostenlose Stufe dafür reicht, zeigt AI Studio
unter „Rate limits“. Ein Lauf braucht sechs Gemini-Aufrufe (fünf Pakete, eine Gruppierung), bei ausgelassenen Beschwerden einen weiteren.

## n8n starten und Workflow importieren

In einem eigenen PowerShell-Fenster:

```powershell
npm run n8n
```

Das startet n8n 2.22.6 (die getestete Version) auf <http://127.0.0.1:5678>. Der erste Start dauert, weil `npx` n8n lädt. Beim ersten
Öffnen legt man ein lokales Konto an. Den Schlüssel liest n8n beim Start; nach einer Änderung in `.env` neu starten.

1. In n8n: **Workflows**, Menü neben „Create workflow“, **Import from file**, `n8n/workflow.json` wählen.
2. Oben rechts **Publish**. Erst dann ist der Webhook erreichbar. Nach dem Start dauert es einige Sekunden, bis er registriert ist.

Der Workflow wird erzeugt (`npm run workflow`) aus `n8n/code/` und `src/gemeinsam/radar.ts`. Änderungen dort machen, nicht in n8n.

## Projekt starten

```powershell
npm run dev
```

<http://localhost:5173> öffnen. Oben rechts muss **„n8n: bereit“** stehen.

## Für die Gruppe über einen Link erreichbar (kostenlos, läuft auf einem Rechner)

Ein Rechner betreibt alles (n8n und Dashboard), die anderen öffnen nur einen Link. Das kostet nichts. Der Rechner muss dafür an sein.

```powershell
# Fenster 1: n8n (wie oben)
npm run n8n

# Fenster 2: fertiger Build mit Passwortschutz (nicht der Entwicklungsserver)
npm run online

# Fenster 3: kostenlose Internetadresse (Cloudflare Quick Tunnel, lädt cloudflared beim ersten Mal nach tools\)
npm run tunnel
```

- In `.env` bei `DASHBOARD_PASSWORT=` ein gemeinsames Passwort eintragen. Ohne Passwort ist das Dashboard für jeden mit dem Link offen.
- Der Tunnel druckt eine Adresse `https://….trycloudflare.com`. **Sie ändert sich bei jedem Start des Tunnels.** Diese Adresse und das Passwort an die Gruppe schicken.
- Ist Port 5173 belegt (zum Beispiel vom Entwicklungsserver), vorher `$env:DASHBOARD_PORT = '5175'` setzen. Dann beide Befehle im selben Fenster starten.
- Alle nutzen denselben Gemini-Schlüssel und damit dasselbe kostenlose Kontingent. Der Server startet den Workflow selbst und lässt n8n lokal zurückmelden. n8n ist über den Link nicht erreichbar.
- Einfacher Schutz: ein gemeinsames Passwort (HTTP-Anmeldung). Es ist kein Schutz gegen gezielte Angriffe. Den Tunnel nur laufen lassen, solange er gebraucht wird.

## Demo in 5 Schritten

1. Fahrzeug wählen (Voreinstellung Tesla Model 3 2023) und **„Neue Beschwerden abrufen“** klicken.
2. Die fünf Schritte laufen live durch. Rechts daneben im n8n-Editor ist der Workflow zu sehen (unter *Executions* der Lauf).
3. Die **Bündelliste** nach Anzahl ansehen: Unfall-Kennzeichnung, deutsche Zusammenfassung, aufklappbare Originaltexte mit NHTSA-Nummer.
4. Ein Bündel bestätigen, bei einem die Kategorie ändern, eines verwerfen, dann **„Freigabe abschließen“**.
5. **Bericht und Protokoll** ansehen. Die Dateien liegen in `protokolle/`.

## Messmodus für die Kosten-Nutzen-Rechnung

Vergleicht die manuelle Einordnung mit der KI: prozentuale Übereinstimmung und Cohens Kappa, Mensch gegen KI und Mensch gegen Mensch.

```powershell
# 1. Erst einen Lauf im Dashboard machen. Der Export nimmt dieselben 50 Beschwerden aus dem Zwischenspeicher.
npm run export-csv
#    anderes Fahrzeug:  npm run export-csv -- --fahrzeug "Ford|Mustang Mach-E|2022"      frisch von der NHTSA: -- --live

# 2. messung\beschwerden-<fahrzeug>.csv in Excel öffnen und die Spalten ausfüllen:
#    "Bedienproblem (ja/nein)" und bei "ja" die Kategorie (erlaubte Werte: messung\kategorien.txt).
#    Für Mensch gegen Mensch die Datei kopieren und von der zweiten Person ausfüllen lassen. Als CSV speichern.

# 3. Vergleichen (Protokoll des Laufs, ein oder zwei ausgefüllte Dateien):
npm run vergleich -- --protokoll protokolle\protokoll-lauf-....json --mensch1 messung\person1.csv --mensch2 messung\person2.csv
```

Das Ergebnis steht in der Konsole und in `messung\auswertung.md`. „nein“ in der ersten Spalte zählt als „Kein Bedienproblem“. Es zählen nur
Beschwerden, die beide Seiten beurteilt haben. Kappa ist „nicht definiert“, wenn eine Seite durchgehend gleich urteilt.

## Wenn etwas schiefgeht

| Situation | Was das Dashboard zeigt |
|---|---|
| n8n läuft nicht, Workflow nicht veröffentlicht | „n8n: nicht erreichbar“ bzw. „Workflow ist nicht veröffentlicht oder startet noch“ |
| `GEMINI_API_KEY` fehlt | Fehler im Schritt „Abruf“ mit Hinweis auf `.env` |
| NHTSA nicht erreichbar | Zwischengespeicherte Daten vom …; ohne Zwischenspeicher eine klare Fehlermeldung |
| Fahrzeug unbekannt | „Keine Beschwerden geliefert. Hersteller, Modell und Baujahr prüfen.“ |
| Gemini ausgefallen oder überlastet | Bis zu vier Versuche je Aufruf, dann Fehler im Schritt „Einordnung“ mit der Meldung von Gemini |
| KI-Antwort nicht eindeutig | Fehler mit Angabe, was nicht stimmt (Paket, Beschwerde-Nummer) |
| n8n meldet länger nichts | Störungsmeldung (30 s am Anfang, sonst 4 Minuten) |
| Freigabe unvollständig | Die Middleware lehnt ab, solange nicht jedes Bündel entschieden ist |

Ein Neuladen der Seite behält den Lauf (Adresse `?lauf=…`). Noch nicht abgeschickte Entscheidungen gehen dabei verloren.

## Grenzen

- Wie gut die Bündel sind, hängt an der Gruppierung durch Gemini. Sie fasst vorsichtig zusammen; ähnliche, aber nicht gleiche Probleme bleiben
  getrennt. Viele kleine Bündel sind dann ein ehrliches Ergebnis und kein Fehler.
- Die Zusammenfassung je Bündel sind die Kurzfassungen der KI (die ersten drei, der Rest steht in den Originaltexten); es gibt keine
  zweite KI-Zusammenfassung je Bündel.
- Gemini lässt gelegentlich eine Beschwerde aus (in zwei von drei echten Läufen bei demselben Paket). Die Anfrage verlangt genau zehn Einträge, und
  fehlende werden einmal nachgefragt. Bleibt eine Lücke, bricht der Lauf mit Meldung ab; dann einfach noch einmal abrufen.
- Nicht gebaut: Ausweich-KI mit Ollama, Trendansicht über Zeit.

## Ordner

```
src/dashboard/    Abruf-Leiste, Fortschritt, Bündel, Freigabe, Bericht und Protokoll
src/gemeinsam/    radar.ts (Fachlogik), messung.ts (CSV, Kappa), Typen, Prüfung der Meldungen, Tests
server/           Vite-Middleware: Rückmeldungen von n8n, Freigabe, Zwischenspeicher, Statusprüfung
n8n/              workflow.json (erzeugt) und code/ (die Code-Knoten als normale JS-Dateien)
cache/ protokolle/ messung/   lokale Daten (nicht im Repository)
scripts/          start-n8n.ps1, baue-workflow.mjs, export-csv.mjs, vergleich.mjs
```

Prüfen: `npm test` und `npm run build`. Der alte Stand (Cockpit-Konzept, „Invertix Review Pipeline“) liegt unverändert auf dem Branch
`konzept-cockpit`.
