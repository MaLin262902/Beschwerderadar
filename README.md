# Honberg Insight

(Arbeitstitel war „Beschwerde-Radar“. Der Name des GitHub-Repositorys und der interne Webhook-Pfad heißen aus technischen Gründen weiter so.)

Beleg 2 „Das Automatisierungsprojekt“, Modul Digitale Intelligenz (M.Sc. Human Factors). Szenario: Entwicklungsabteilung der fiktiven
Firma Honberg Motors, die Cockpits entwirft (Cockpit- und HMI-Design). Fahrerbeschwerden werden heute von Hand gelesen und in Excel
einsortiert. Das ist monoton und uneinheitlich, und Muster fallen spät auf. Das Werkzeug erledigt die Vorarbeit, **ein Nutzer gibt die Ergebnisse frei**.

Datenquelle sind echte, öffentliche Beschwerden der US-Behörde NHTSA (Complaints-API) und deren Rückrufe. Im Szenario stehen die Beschwerden
stellvertretend für interne Kundentickets. Alles läuft lokal auf einem Rechner und kostet nichts (Gemini-Gratisstufe, Cloudflare-Tunnel).

```mermaid
flowchart LR
  D[Dashboard im Browser] -->|Abruf starten| S[Dashboard-Server]
  S -->|Webhook| N[n8n-Workflow]
  N -->|NHTSA-API| A[(Beschwerden und Rückrufe)]
  N -->|Gemini-API| G[(Einordnung, Probleme, Zusammenfassung)]
  N -->|Meldung nach jedem Schritt| S
  S -->|Fortschritt, Systemfenster| D
  D -->|Freigabe durch den Nutzer| S
  S -->|Wait-Knoten wird fortgesetzt| N
  N --> B[Bericht und Protokoll]
```

## Ablauf des Workflows

1. **Abruf:** Die neuesten Beschwerden zu einem Fahrzeug von der NHTSA (Menge einstellbar, Standard 50, bis 1000) und die offiziellen Rückrufe
   zum Fahrzeug. Gelingt der Abruf, wird er lokal in `cache/` zwischengespeichert. Fällt die NHTSA aus, nutzt der Workflow den letzten Abruf,
   und das Dashboard zeigt deutlich **„Zwischengespeicherte Daten vom …“**. Fallen nur die Rückrufe aus, entfallen allein die Rückruf-Hinweise.
2. **Einordnung:** Gemini bewertet die Beschwerden in Paketen zu zehn (damit die kostenlose Stufe reicht): im Bereich Cockpit und HMI oder
   „Außerhalb unseres Bereichs“, Problemfeld aus der eigenen Liste (höchstens zehn), deutsches Problem-Label, Kurzfassung, Begründung. Passt kein
   Problemfeld, darf die KI ein neues **vorschlagen**; es ist im Dashboard als „neu von der KI vorgeschlagen“ gekennzeichnet und wird bei der
   Freigabe bestätigt. Jede Antwort wird gegen das Schema geprüft. Lässt Gemini eine Beschwerde aus, werden genau diese noch einmal abgefragt.
   **Alles andere Unklare (erfundenes Problemfeld, Widerspruch, Lücke auch nach der Nachfrage) bricht den Lauf mit klarer Meldung ab. Es wird nichts geraten.**
3. **Gruppierung:** Ein weiterer Gemini-Aufruf fasst ähnliche Beschwerden zu Gruppen mit gemeinsamem Label zusammen (nur innerhalb eines
   Problemfelds; jede Beschwerde muss genau einmal vorkommen). Ein Problem ist Problemfeld plus Label; gleiche Namen werden mit (1) und (2) unterschieden.
   Die Zahl der Beschwerden und die davon mit Unfall, Verletzten oder Toten kommen aus den NHTSA-Feldern, nicht von der KI.
4. **Aufbereitung:** Gemini schreibt je Problem eine Zusammenfassung aus drei bis vier Sätzen. **Jeder Satz nennt seine Quellen** (NHTSA-Nummern); der Code
   prüft, dass sie zum Problem gehören. Außerdem schlägt Gemini mögliche Rückrufe aus der abgerufenen Liste vor; Nummern, die dort nicht stehen,
   werden verworfen. Im Dashboard steht hinter jedem Satz ein kleines Quellen-Symbol: Darüberfahren nennt die NHTSA-Nummern, ein Klick markiert alle diese Beschwerden in den Originaltexten. Das Gleiche macht ein Klick auf „mit Unfall oder Verletzten“ für die betroffenen Beschwerden. Das Rückruf-Symbol ist ein Vorschlag der KI und
   verlinkt zum offiziellen Rückrufportal der NHTSA. Eine unbrauchbare Antwort bricht den Lauf nicht ab: Das Problem bleibt dann ohne Zusammenfassung.
5. **Freigabe:** Der Workflow wartet. Im Dashboard bestätigt oder verwirft der Nutzer jedes Problem in einem eigenen Fenster und kann dabei das
   Problemfeld ändern oder neu anlegen. Beschwerden **außerhalb unseres Bereichs** stehen unten in einer eigenen Karte; was doch dazugehört, lässt sich einem Problem zuordnen
   oder in einem neuen Problem sammeln und zählt dann im Bericht mit.
6. **Bericht:** Nur freigegebene Probleme kommen in den Bericht (HTML-Dokument, im Dashboard angezeigt, druck- und als PDF speicherbar). Das Protokoll enthält
   alle Probleme, die Einordnung jeder Beschwerde, die Zuordnungen und die Korrekturen des Nutzers.

Standard-Problemfelder (unter „Einstellungen“ änderbar): Anzeige fällt aus oder ist unlesbar; Warnung oder Meldung unklar oder fehlt; Bedienung reagiert nicht
(Touch, Tasten, Hebel); Assistenzsystem: Anzeige oder Verhalten unklar; Sprachsteuerung und Infotainment; Sonstiges Cockpit-Problem.

**Zuständigkeit:** Im Bereich ist alles, was im Cockpit sichtbar, hörbar oder bedienbar ist (Armaturenbrett, Displays, Warnungen, Tasten, Lenkstockhebel,
Sprachsteuerung, Assistenzsysteme in Anzeige und Fahrverhalten, technische Themen, die Anzeige oder Assistenz stören). Außerhalb liegen zum Beispiel Türen,
Reifen und Karosserie. Die Entscheidung trifft die KI nach diesen Regeln, der Nutzer kann sie unten korrigieren.

## Voraussetzungen und Installation

Windows mit PowerShell, Node.js 22 (getestet mit 22.19), Internet, ein Gemini-Schlüssel aus
[Google AI Studio](https://aistudio.google.com/apikey).

```powershell
npm install
Copy-Item .env.example .env
```

In `.env` den Schlüssel bei `GEMINI_API_KEY=` eintragen (die Datei steht in `.gitignore`; der Schlüssel wird nur von n8n gelesen).
Das Modell steht in `GEMINI_MODEL`, Voreinstellung `gemini-3.5-flash-lite`. Ob die kostenlose Stufe dafür reicht, zeigt AI Studio
unter „Rate limits“. Ein Lauf mit 50 Beschwerden braucht etwa 13 Gemini-Aufrufe (fünf Pakete, eine Gruppierung, sieben Blöcke Zusammenfassung),
bei ausgelassenen Beschwerden weitere. 1000 Beschwerden sind rund 200 Aufrufe: Das Dashboard warnt vor dem Start.

**Grenzen der kostenlosen Stufe** (AI Studio, Ratenbegrenzung, Stand 14.11.2026, für `gemini-3.5-flash-lite`): 15 Aufrufe pro Minute und 500 pro Tag, geteilt von allen,
die denselben Schlüssel nutzen. Die Modelle `gemini-3.6-flash` und `gemini-3.8-flash` erlauben nur 5 pro Minute und 20 pro Tag und taugen deshalb nicht. Ein Lauf mit 50
Beschwerden bleibt knapp unter der Minutengrenze. Ab etwa 12 Aufrufen je Lauf wartet der Workflow deshalb vor jedem Aufruf drei Sekunden, sonst käme Gemini mit
Fehler 429 zurück, und Zusammenfassungen fehlten. Das Tageslimit lässt sich nicht umgehen: Mehrere große Läufe am Tag können es aufbrauchen. Die aktuellen Zahlen stehen in
AI Studio unter „Rate limits“ und können sich ändern.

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

<http://localhost:5173> öffnen. Oben rechts muss **„System bereit“** stehen; beim Darüberfahren zeigt es n8n, Workflow, Gemini-Schlüssel und NHTSA.
Im Menü oben steht außerdem das Verzeichnis der **Fachbegriffe** (FSD, ADAS, HUD, OTA …).

## Bedienung

- Nach dem Durchlauf schrumpft die obere Leiste auf eine Zeile. Dann erscheint im Kopf **„Neue Auswertung“** und führt zurück zum Anfang. Nur dort wird jetzt neu begonnen: In der Leiste entfällt der Abruf-Knopf, Fahrzeug und Einstellungen sind gesperrt.
- Im Kopf: das Logo der Honberg Motors AG und rechts der Schiebeschalter für **Tag und Nacht** (Voreinstellung Nacht, je Browser gemerkt).
- Die gefundenen Probleme liegen in einer eingeklappten Leiste. Sie pulsiert, sobald geprüft werden kann; ein Klick klappt alle aus.
- Rückruf-Vorschläge öffnen per Klick. Rückrufe und „Außerhalb unseres Bereichs“ sind am Ende eingeklappt.
- **Bestätigen** öffnet ein Fenster: Problemfeld prüfen, ändern oder neu anlegen (auf Wunsch auch für künftige Auswertungen), passende Beschwerden
  von außerhalb dazunehmen, dann „Jetzt bestätigen“. **Verwerfen** fragt kurz nach. Jede Entscheidung wird unten kurz bestätigt und lässt sich ändern oder zurücknehmen.
- **„Freigabe abschließen“** springt zum nächsten offenen Problem, bis alle entschieden sind.
- **Fachbegriffe** zeigt ohne Suchwort nur Begriffe, die in der aktuellen Auswertung vorkommen. Die Suche dort geht immer über alle gespeicherten Begriffe, auch vor der ersten Auswertung.

## Einstellungen im Dashboard

- **Entweder nach Anzahl oder nach Zeitraum:** „Anzahl“ nimmt die neuesten N Beschwerden (feste Stufen 25 bis 1000 oder eigene Zahl ab 10). „Zeitraum“ nimmt alle Beschwerden
  aus der Zeit (alle, 3, 6, 12, 24 Monate oder eigener Zeitraum), höchstens 1000. Die nicht gewählte Seite ist ausgegraut. Ab 100 Beschwerden fragt das Dashboard vor dem Start nach.
- **Problemfelder:** bis zu zehn, frei benennbar. Die Einstellungen bleiben im Browser der jeweiligen Person gespeichert.
  **„Problemfelder anpassen“** öffnet die Bearbeitung: umbenennen, entfernen, hinzufügen, ursprüngliche Vorgabe laden. Speichern gilt sofort.
  Der Messmodus nutzt weiter die ursprüngliche Vorgabe aus `src/gemeinsam/radar.ts`.
- **Fahrzeug:** nur die feste Auswahl (die sechs Fahrzeuge der Liste in `src/gemeinsam/radar.ts`).
- **Erneut versuchen:** erscheint bei einem fehlgeschlagenen Lauf und startet ihn mit denselben Einstellungen.

## Mit einem Doppelklick starten (ohne VS Code)

Doppelklick auf `Insight-starten.cmd` im Projektordner. Es öffnet sich **ein Fenster**, das n8n, Dashboard und Internet-Tunnel im Hintergrund startet
und danach **Link und Passwort** anzeigt.

- **K** kopiert Link und Passwort, **Q** beendet alles. Das Schließen des Fensters beendet ebenfalls alles.
- Reißt der Tunnel ab (zum Beispiel nach dem Ruhezustand), startet das Fenster ihn neu und zeigt den **neuen Link**.
- Läuft schon eine Instanz, fragt das Fenster nach, bevor es sie ersetzt.
- Die Meldungen der Programme stehen in `logs\`.
- Ohne `DASHBOARD_PASSWORT` in `.env` wird kein Internet-Link geöffnet.

Voraussetzung ist die einmalige Installation oben und der importierte Workflow.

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
2. Die sechs Schritte laufen live durch, im **Systemfenster** steht, was gerade passiert (Anfragen und Antworten von Gemini unter „Details“).
   Parallel ist im n8n-Editor der Workflow zu sehen (unter *Executions* der Lauf).
3. Die **Problemliste** ansehen: Zusammenfassung mit Quellen beim Darüberfahren, Rückruf-Hinweis, aufklappbare Originaltexte.
4. Probleme bestätigen oder verwerfen, bei einem im Fenster das Problemfeld ändern, unten eine Beschwerde „außerhalb unseres Bereichs“ zuordnen, dann **„Freigabe abschließen“**.
5. **Bericht und Protokoll** ansehen. Die Dateien liegen in `protokolle/`.

## Messmodus für die Kosten-Nutzen-Rechnung

Vergleicht die manuelle Einordnung mit der KI: prozentuale Übereinstimmung und Cohens Kappa, Mensch gegen KI und Mensch gegen Mensch.

```powershell
# 1. Erst einen Lauf im Dashboard machen. Der Export nimmt dieselben 50 Beschwerden aus dem Zwischenspeicher.
npm run export-csv
#    anderes Fahrzeug:  npm run export-csv -- --fahrzeug "Ford|Mustang Mach-E|2022"      frisch von der NHTSA: -- --live

# 2. messung\beschwerden-<fahrzeug>.csv in Excel öffnen und die Spalten ausfüllen:
#    "Bedienproblem (ja/nein)" (ja = im Bereich Cockpit und HMI) und bei "ja" das Problemfeld (erlaubte Werte: messung\kategorien.txt).
#    Für Mensch gegen Mensch die Datei kopieren und von der zweiten Person ausfüllen lassen. Als CSV speichern.

# 3. Vergleichen (Protokoll des Laufs, ein oder zwei ausgefüllte Dateien):
npm run vergleich -- --protokoll protokolle\protokoll-lauf-....json --mensch1 messung\person1.csv --mensch2 messung\person2.csv
```

Das Ergebnis steht in der Konsole und in `messung\auswertung.md`. „nein“ in der ersten Spalte zählt als „Kein Bedienproblem“. Es zählen nur
Beschwerden, die beide Seiten beurteilt haben. Kappa ist „nicht definiert“, wenn eine Seite durchgehend gleich urteilt.

## Wenn etwas schiefgeht

| Situation | Was das Dashboard zeigt |
|---|---|
| n8n läuft nicht, Workflow nicht veröffentlicht, Schlüssel fehlt | „System nicht bereit“, beim Darüberfahren steht, was fehlt |
| `GEMINI_API_KEY` fehlt | Fehler im Schritt „Abruf“ mit Hinweis auf `.env` |
| NHTSA nicht erreichbar | Zwischengespeicherte Daten vom …; ohne Zwischenspeicher eine klare Fehlermeldung |
| Fahrzeug unbekannt | „Keine Beschwerden geliefert. Hersteller, Modell und Baujahr prüfen.“ |
| Gemini ausgefallen oder überlastet | Bis zu fünf Versuche je Aufruf, dann Fehler mit der Meldung von Gemini und der Knopf „Erneut versuchen“ |
| KI-Antwort nicht eindeutig | Fehler mit Angabe, was nicht stimmt (Paket, Beschwerde-Nummer); bei den Zusammenfassungen stattdessen „Probleme ohne Zusammenfassung“ |
| n8n meldet länger nichts | Störungsmeldung (30 s am Anfang, sonst 4 Minuten) |
| Freigabe unvollständig | Die Middleware lehnt ab, solange nicht jedes Problem entschieden ist |

Ein Neuladen der Seite behält den Lauf (Adresse `?lauf=…`). Noch nicht abgeschickte Entscheidungen gehen dabei verloren.

## Grenzen

- Wie gut die Probleme sind, hängt an der Gruppierung durch Gemini. Sie fasst vorsichtig zusammen; ähnliche, aber nicht gleiche Probleme bleiben
  getrennt. Viele kleine Probleme sind dann ein ehrliches Ergebnis und kein Fehler.
- Die Zusammenfassungen und Rückruf-Vorschläge stammen von der KI. Der Code prüft Form, Quellen und Rückrufnummern, nicht ob ein Satz inhaltlich stimmt;
  deshalb stehen die Quellen dabei, und der Rückruf ist als „Vorschlag der KI, nicht geprüft“ gekennzeichnet.
- Der Link zum Rückrufportal führt über die Kampagnennummer auf <https://www.nhtsa.gov/recalls>. Die Seite ist eine Anwendung der NHTSA; ob die Suche mit
  der Nummer vorbelegt ist, hängt von deren Seite ab.
- Die Fachbegriffe sind von Hand geschrieben und zur Orientierung gedacht, nicht als geprüfte Definition.
- Gemini lässt gelegentlich eine Beschwerde aus (in zwei von drei echten Läufen bei demselben Paket). Die Anfrage verlangt genau zehn Einträge, und
  fehlende werden einmal nachgefragt. Bleibt eine Lücke, bricht der Lauf mit Meldung ab; dann einfach noch einmal abrufen.
- Nicht gebaut: Ausweich-KI mit Ollama, Trendansicht über Zeit.

## Ordner

```
src/dashboard/    Abruf-Leiste, Einstellungen, Fortschritt, Systemfenster, Probleme, Ausgeschlossene, Rückrufe, Fachbegriffe, Bericht
src/gemeinsam/    radar.ts (Fachlogik), messung.ts (CSV, Kappa), Typen, Prüfung der Meldungen, Tests
server/           Vite-Middleware: Rückmeldungen von n8n, Freigabe, Zwischenspeicher, Statusprüfung
n8n/              workflow.json (erzeugt) und code/ (die Code-Knoten als normale JS-Dateien)
cache/ protokolle/ messung/   lokale Daten (nicht im Repository)
scripts/          start-n8n.ps1, starte-alles.ps1, baue-workflow.mjs, export-csv.mjs, vergleich.mjs
```

Prüfen: `npm test` und `npm run build`. Der alte Stand (Cockpit-Konzept, „Invertix Review Pipeline“) liegt unverändert auf dem Branch
`konzept-cockpit`.
