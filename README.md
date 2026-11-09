# Invertix Review Pipeline

Beleg 2 „Das Automatisierungsprojekt“ im Modul Digitale Intelligenz (M.Sc. Human Factors). Das Werkzeug prüft
Cockpit-Entwürfe automatisch auf Gestaltungsfehler. Ein Ablauf in n8n schickt einen Screenshot des Cockpits an Google
Gemini, lässt die KI Unfallszenarien herleiten (Inversion), sucht passende Rückrufe bei der US-Behörde NHTSA und legt jeden
Befund einem Menschen zur Freigabe vor. Ohne diese Entscheidung wird nichts gespeichert.

Gedacht für eine einzelne Live-Vorführung auf einem Rechner, kein Produktivsystem. Alles läuft lokal.

```
Cockpit Lab (React)            Vite-Server                    n8n (lokal)
 Entwurf prüfen  ── Webhook ─▶ Proxy /n8n ───────────────▶ Workflow
 Dashboard      ◀── Abfrage ── /api/lauf  ◀── /api/callback ◀─ "Melden"-Knoten nach jedem Schritt
 Freigabe        ── /api/freigabe ─────────▶ resumeUrl ────▶ Wait-Knoten wartet auf den Menschen
```

## Voraussetzungen

- Windows mit PowerShell, Node.js 22 (getestet mit 22.19) und Internet
- Ein Gemini-API-Schlüssel aus [Google AI Studio](https://aistudio.google.com/apikey)
- Docker ist nicht nötig, n8n läuft über `npx`

## Installation

```powershell
npm install
Copy-Item .env.example .env
```

Dann `.env` öffnen und den Schlüssel eintragen (`GEMINI_API_KEY=...`). Die Datei steht in `.gitignore`. Der Schlüssel wird nur
von n8n gelesen, nie vom Browser.

Das Modell steht in `GEMINI_MODEL`. Voreinstellung ist `gemini-3.5-flash-lite` (laut Google-Dokumentation vom 9.11.2026
stabil, mit Bildeingabe und strukturierter Ausgabe). Ob die kostenlose Stufe dafür reicht, steht im AI-Studio-Dashboard
unter „Rate limits“. Die Dokumentation nennt keine festen Zahlen. Eine Prüfung braucht höchstens zwei Aufrufe.

## n8n starten

In einem eigenen PowerShell-Fenster:

```powershell
npm run n8n
```

Das Skript liest `.env`, setzt die nötigen Einstellungen und startet n8n 2.22.6 (die getestete Version) auf
<http://127.0.0.1:5678>. Der erste Start dauert, weil `npx` n8n lädt. Beim ersten Öffnen fragt n8n nach einem lokalen Konto;
das bleibt auf diesem Rechner.

Der Schlüssel aus `.env` wird beim Start gelesen. Nach einer Änderung n8n neu starten.

## Workflow importieren

1. In n8n: **Workflows**, Menü neben „Create workflow“ und **Import from file**, dann `n8n/workflow.json` wählen.
2. Oben rechts **Publish** klicken. Erst dann ist der Webhook erreichbar.
3. Nach dem Start von n8n dauert es einige Sekunden, bis der Webhook registriert ist. Das Dashboard zeigt oben
   **n8n: bereit**, sobald alles steht.

Der Workflow ist erzeugt. Änderungen gehören in `n8n/code/` oder in `src/cockpit/data/cards.ts`, danach:

```powershell
npm run workflow
```

## Projekt starten

```powershell
npm run dev
```

Dann <http://localhost:5173> öffnen. Ohne Gemini-Schlüssel und ohne n8n startet die Seite trotzdem: Das Cockpit Lab und das
Dashboard sind sichtbar. Eine Prüfung meldet dann klar, was fehlt. Eine Vorschau des Dashboards mit erfundenen Beispieldaten
(deutlich gekennzeichnet) gibt es unter <http://localhost:5173/?vorschau>.

## Ablauf der Demo in 6 Schritten

1. **Cockpit Lab öffnen** und die Vorgaben einstellen, z. B. „Kontrast und Lesbarkeit“ auf *invertiert*. In die Beschreibung
   schreiben, was man im Bild nicht sieht (Töne, Ansagen).
2. **„Entwurf prüfen“ klicken.** Die Seite macht einen Screenshot des Cockpits und startet den Workflow. Danach wechselt sie
   zum Dashboard.
3. **Geteilter Bildschirm:** links das Dashboard, rechts der n8n-Editor. Im Dashboard laufen die sieben Schritte nacheinander
   durch. Jeder Schritt wird von einem Knoten in n8n gemeldet.
4. **Befunde ansehen:** Risikostufe, Begründung, Unfallszenario, betroffene Vorgabe und der Rückruf aus der NHTSA-Suche. Mit
   „Im Screenshot zeigen“ markiert das Dashboard den Bereich im Bild.
5. **Einen Befund bestätigen, einen verwerfen** und **„Freigabe abschließen“** klicken. Erst jetzt läuft der Workflow weiter.
6. **Prüfprotokoll zeigen:** Entscheidungen, Abgleich mit den im Lab eingebauten Fehlern und die gespeicherte Datei im Ordner
   `protokolle/`.

### n8n-Editor live verfolgen

Der veröffentlichte Workflow läuft im Hintergrund, im Editor sieht man ihn unter **Executions**. Wer die Knoten im Editor
live grün werden sehen will, setzt in `.env` `VITE_N8N_WEBHOOK_PFAD=webhook-test`, startet `npm run dev` neu und klickt im
Editor vor jedem Lauf auf **Execute workflow**. Dieser Testmodus ist nicht durchgespielt worden; der veröffentlichte Modus
schon. Vor der Präsentation also beides in der Generalprobe ausprobieren.

## Was das Dashboard ehrlich zeigt

- **Referenzfall:** Der Tesla-Rückruf 24V-051 (Warnleuchten für Bremse, Park und ABS mit zu kleiner Schrift, rund 2,19 Mio.
  Fahrzeuge) wird über seine Kampagnennummer bei der NHTSA abgerufen und im Dashboard immer als **Referenzfall** gekennzeichnet,
  mit gestricheltem Rahmen. Er ist kein Suchtreffer. Findet die Suche denselben Rückruf auch selbst, steht dort „Suchtreffer“
  und ein Hinweis auf den Referenzfall.
- **Suchtreffer:** Ein Befund bekommt einen Rückruf nur, wenn mindestens zwei Suchbegriffe der KI im NHTSA-Text vorkommen.
  Sonst steht dort „keinen passenden Rückruf gefunden“, und bei einem Ausfall der Abfrage „Abfrage fehlgeschlagen“. Die NHTSA
  sucht nach Fahrzeug, nicht nach Fehlerart; der Suchraum sind sechs Elektrofahrzeuge (`SUCHFAHRZEUGE` in
  `src/gemeinsam/referenzfall.ts`). Die Treffer sind Stichwortvergleiche, keine fachliche Prüfung. Das Publikum sieht den
  Rückruftext und kann selbst urteilen.
- **Akustische Informationsdarstellung:** Im Prüfkatalog als „nicht visuell prüfbar“ gekennzeichnet. Die KI darf sie nur
  anhand der Beschreibung bewerten. Das Dashboard zeigt dazu immer „nur anhand der Beschreibung bewertet“, auch wenn die KI
  etwas anderes behaupten würde.
- **Eingebaute Fehler:** Welche Vorgaben im Lab invertiert sind, geht nie an die KI. Es fließt nur ins Protokoll, für den
  Vergleich „gefunden / übersehen“.

### Risikostufe

Schwere (1 bis 5) mal Wahrscheinlichkeit (1 bis 5), beides schätzt die KI: ab 15 kritisch, ab 9 hoch, ab 4 mittel, sonst
niedrig. Ein echter Suchtreffer hebt mindestens auf „hoch“. Der Referenzfall ändert die Stufe nie.

## Wenn etwas schiefgeht

| Situation | Was das Dashboard zeigt |
|---|---|
| n8n läuft nicht | „n8n: nicht erreichbar“, der Knopf meldet es klar |
| Workflow nicht veröffentlicht | „Workflow ist nicht veröffentlicht oder startet noch“ |
| `GEMINI_API_KEY` fehlt | Fehler im Schritt „Hochgeladen“ mit Hinweis auf `.env` |
| Gemini ausgefallen oder überlastet | Zwei Versuche, dann Fehler im Schritt „KI-Prüfung“ mit der Meldung von Gemini |
| KI-Antwort entspricht nicht dem Schema | Fehler mit Angabe, was fehlt, kein Absturz |
| n8n meldet über 30 Sekunden (am Anfang) oder 150 Sekunden nichts | Störungsmeldung |
| Freigabe unvollständig | Die Middleware lehnt ab, solange nicht jeder Befund entschieden ist |

Ein Neuladen der Seite behält den Lauf (Adresse `?lauf=…`). Die Entscheidungen, die noch nicht abgeschickt sind, gehen dabei
verloren.

## Ausweich-KI (noch nicht gebaut)

Im Workflow liegt ein deaktivierter, nicht verbundener Platzhalter „Ollama“. In `.env` sind `OLLAMA_URL` und `OLLAMA_MODEL`
vorbereitet. Gebaut ist dazu noch nichts.

## Ordner

```
src/cockpit/      Kopie des Cockpits aus Projekt 1 (ohne Ton), mit den 11 Vorgaben
src/pruefung/     Cockpit Lab: Schalter, Beschreibung, Screenshot, Knopf „Entwurf prüfen“
src/dashboard/    Fortschritt, Befunde, Freigabe, Prüfprotokoll
src/gemeinsam/    Datentypen, Prüfung der Nachrichten, Tests
server/           Vite-Middleware: Rückmeldungen von n8n, Freigabe, Statusprüfung
n8n/              workflow.json (erzeugt) und code/ (die Code-Knoten als normale JS-Dateien)
protokolle/       Prüfprotokolle, die n8n schreibt (nicht im Repository)
scripts/          start-n8n.ps1, baue-workflow.mjs
```

Prüfen: `npm test` und `npm run build`.

## Screenshot

Der Screenshot entsteht im Browser mit modern-screenshot. html-to-image wurde getestet und verworfen: Es ließ alle
SVG-Inhalte (Tachos, Karte, Spuransicht, Logo) weg. Der Ton aus Projekt 1 ist nicht übernommen.
