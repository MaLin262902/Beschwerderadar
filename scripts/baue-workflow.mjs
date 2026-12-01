/**
 * Erzeugt n8n/workflow.json aus den Code-Dateien in n8n/code und der Fachlogik in src/gemeinsam/radar.ts.
 * Die Fachlogik wird mit esbuild von TypeScript in JavaScript übersetzt und in die Code-Knoten eingebettet, damit
 * Tests, Skripte und Workflow denselben Code benutzen.
 * Aufruf: npm run workflow
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (...teile) => readFileSync(path.join(wurzel, ...teile), 'utf-8');

// radar.ts als JavaScript ohne export-Schlüsselwörter (Funktionen und Konstanten stehen dann direkt im Code-Knoten)
// Die Code-Knoten kennen keine Importe: Das Logo aus logo.ts steht direkt davor.
const fachlogik = lies('src', 'gemeinsam', 'logo.ts') + lies('src', 'gemeinsam', 'radar.ts').replace(/^import \{ LOGO_BERICHT \} from '\.\/logo\.ts';\r?\n/m, '');
const radarJs = transformSync(fachlogik, { loader: 'ts', format: 'esm' })
  .code.replace(/^export\s+(?=(const|function|let)\b)/gm, '')
  .replace(/^export\s*\{[^}]*\};?\s*$/gm, '');
const helfer = lies('n8n', 'code', '_helfer.js');

const RADAR_NAMEN = [...radarJs.matchAll(/^(?:const|function)\s+([A-Za-z_]\w*)/gm)].map((m) => m[1]);
const HELFER_NAMEN = ['fehlerErgebnis', 'geminiDaten', 'baueEinordnungsAnfrage', 'baueAufbereitungsAnfrage', 'verlaufMitDetail'];

/** Code eines Knotens: Fachlogik und Hilfsfunktionen nur, wenn der Knoten sie benutzt, dann der Knoten selbst. */
function codeFuer(datei) {
  const koerper = lies('n8n', 'code', datei);
  const nutzt = (text, namen) => namen.some((n) => new RegExp(`\\b${n}\\b`).test(text));
  const mitHelfer = nutzt(koerper, HELFER_NAMEN);
  // Die Hilfsfunktionen benutzen selbst Fachlogik (zum Beispiel die Problemfelder)
  const mitRadar = nutzt(mitHelfer ? helfer + '\n' + koerper : koerper, RADAR_NAMEN);
  return [mitRadar ? '// --- Fachlogik (src/gemeinsam/radar.ts) ---\n' + radarJs : '', mitHelfer ? helfer : '', koerper].filter(Boolean).join('\n\n');
}

// ---------- Hilfen zum Bauen der Knoten ----------

const uuid = (text) => {
  const h = createHash('md5').update(text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

const knoten = [];
const verbindungen = {};

function neu(name, type, typeVersion, position, parameters = {}, extra = {}) {
  knoten.push({ parameters, id: uuid(name), name, type, typeVersion, position, ...extra });
  return name;
}

/** Verbindet Ausgang `ausgang` von `von` mit `nach`. */
function verbinde(von, nach, ausgang = 0) {
  verbindungen[von] ??= { main: [] };
  verbindungen[von].main[ausgang] ??= [];
  verbindungen[von].main[ausgang].push({ node: nach, type: 'main', index: 0 });
}

const code = (name, position, datei) => neu(name, 'n8n-nodes-base.code', 2, position, { jsCode: codeFuer(datei) });

const wenn = (name, position, linkerWert = '={{ $json.ok }}') =>
  neu(name, 'n8n-nodes-base.if', 2.2, position, {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [{ id: uuid(name + linkerWert), leftValue: linkerWert, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
      combinator: 'and',
    },
    options: {},
  });

/** Meldung an das Dashboard (über die Middleware). Ein Fehler beim Melden beendet den Workflow nicht. */
const melden = (name, position, jsonBody = '={{ JSON.stringify($json.meldung) }}', url = '={{ $json.callbackUrl }}') =>
  neu(name, 'n8n-nodes-base.httpRequest', 4.2, position, { method: 'POST', url, sendBody: true, specifyBody: 'json', jsonBody, options: { timeout: 10000 } }, { onError: 'continueRegularOutput' });

const GEMINI_URL =
  "={{ ($env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com') + '/v1beta/models/' + ($env.GEMINI_MODEL || 'gemini-3.5-flash-lite') + ':generateContent' }}";

/** Ein Aufruf je Paket. Läuft in einer Schleife (siehe `schleife`), damit n8n jedes Paket einzeln wiederholt, wenn es scheitert. */
const gemini = (name, position, anfrage = '$json.anfrage') =>
  neu(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    position,
    {
      method: 'POST',
      url: GEMINI_URL,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'x-goog-api-key', value: '={{ $env.GEMINI_API_KEY }}' }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: `={{ JSON.stringify(${anfrage}) }}`,
      options: { timeout: 90000 },
    },
    // Bei Fehlern (Zeitüberschreitung, 429, 5xx, Überlastung) bis zu fünfmal versuchen, dann übernimmt der Auswerte-Knoten mit einer klaren Meldung.
    { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000, onError: 'continueRegularOutput' },
  );

/** Kurze Pause vor einem Gemini-Aufruf (Sekunden aus dem Eintrag der Schleife). Bei 0 läuft der Workflow sofort weiter. */
const pause = (name, position, sekunden) =>
  neu(name, 'n8n-nodes-base.wait', 1.1, position, { resume: 'timeInterval', amount: `={{ ${sekunden} }}`, unit: 'seconds' }, { webhookId: uuid('pause-' + name) });

const NHTSA = "($env.NHTSA_BASE_URL || 'https://api.nhtsa.gov')";
const FZG = (feld) => `$('Eingabe prüfen').first().json.fahrzeug.${feld}`;
const FAHRZEUG_QUERY = `'?make=' + encodeURIComponent(${FZG('make')}) + '&model=' + encodeURIComponent(${FZG('model')}) + '&modelYear=' + ${FZG('modelYear')}`;
const NHTSA_URL = `={{ ${NHTSA} + '/complaints/complaintsByVehicle' + ${FAHRZEUG_QUERY} }}`;
const RUECKRUF_URL = `={{ ${NHTSA} + '/recalls/recallsByVehicle' + ${FAHRZEUG_QUERY} }}`;

// ---------- Anordnung ----------
// Der Ablauf steht in Zeilen von links nach rechts, eine Zeile je Abschnitt. Schleifen (je ein Paket pro Durchlauf) hängen eine Stufe darunter.

const SPALTE = 250;
const ZEILE = 520;
const P = (spalte, zeile, versatz = 0) => [200 + spalte * SPALTE, zeile * ZEILE + versatz];
const UNTEN = 150;

// n8n prüft bei „Wiederholen“ nur das erste Ergebnis eines Knotens. Läuft jedes Paket als eigener Durchlauf, wird jedes einzeln wiederholt.
const schleife = (name, position) => neu(name, 'n8n-nodes-base.splitInBatches', 3, position, { batchSize: 1, options: {} });

// Zeile 1: Eingang und Abruf der Beschwerden
const webhook = neu('Webhook Beschwerden', 'n8n-nodes-base.webhook', 2, P(0, 0), { httpMethod: 'POST', path: 'beschwerde-radar', responseMode: 'onReceived', options: {} }, { webhookId: uuid('webhook-beschwerde-radar') });
const eingabe = code('Eingabe prüfen', P(1, 0), 'eingabe-pruefen.js');
const eingabeOk = wenn('Eingabe gültig?', P(2, 0));
const meldenEingang = melden('Melden: Eingang', P(3, 0));
const nhtsa = neu('NHTSA: Beschwerden abrufen', 'n8n-nodes-base.httpRequest', 4.2, P(4, 0), { method: 'GET', url: NHTSA_URL, options: { timeout: 30000 } }, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
const abrufAuswerten = code('Abruf auswerten', P(5, 0), 'abruf-auswerten.js');
const liveDa = wenn('Live-Daten?', P(6, 0), '={{ $json.live }}');
const cacheSpeichern = neu('Cache speichern', 'n8n-nodes-base.httpRequest', 4.2, P(7, 0, -UNTEN), { method: 'POST', url: '={{ $json.cacheUrl }}', sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.cacheBody) }}', options: { timeout: 10000 } }, { onError: 'continueRegularOutput' });
const cacheNoetig = wenn('Zwischenspeicher nötig?', P(7, 0, UNTEN), '={{ $json.nachCache }}');
const cacheLesen = neu('Cache lesen', 'n8n-nodes-base.httpRequest', 4.2, P(8, 0, UNTEN), { method: 'GET', url: '={{ $json.cacheUrl }}', options: { timeout: 10000 } }, { onError: 'continueRegularOutput' });
const cacheAuswerten = code('Cache auswerten', P(9, 0, UNTEN), 'cache-auswerten.js');
const cacheOk = wenn('Zwischenspeicher gültig?', P(10, 0, UNTEN));

// Zeile 2: Rückrufe und Einordnung
const bereit = code('Beschwerden bereit', P(0, 1), 'beschwerden-bereit.js');
const meldenAbruf = melden('Melden: Abruf fertig', P(1, 1));
const rueckrufeAbrufen = neu('NHTSA: Rückrufe abrufen', 'n8n-nodes-base.httpRequest', 4.2, P(2, 1), { method: 'GET', url: RUECKRUF_URL, options: { timeout: 30000 } }, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
const rueckrufeAuswerten = code('Rückrufe auswerten', P(3, 1), 'rueckrufe-auswerten.js');
const meldenRueckrufe = melden('Melden: Rückrufe', P(4, 1));
const pakete = code('Pakete bilden', P(5, 1), 'pakete-bilden.js');
const paketSchleife = schleife('Pakete einzeln abfragen', P(6, 1));
const meldenPaket = melden('Melden: Paket', P(7, 1, UNTEN));
const pausePaket = pause('Pause vor Einordnung', P(8, 1, UNTEN), "$('Pakete einzeln abfragen').item.json.pause");
const geminiEinordnung = gemini('Gemini: Einordnung', P(9, 1, UNTEN), "$('Pakete einzeln abfragen').item.json.anfrage");
const einordnungAuswerten = code('Einordnung auswerten', P(7, 1), 'einordnung-auswerten.js');
const einordnungOk = wenn('Einordnung gültig?', P(8, 1));
const nachfrageNoetig = wenn('Nachfrage nötig?', P(9, 1), '={{ $json.teilweise }}');

// Zeile 3: Nachfrage, Gruppierung, Probleme
const nachfrageVorbereiten = code('Nachfrage vorbereiten', P(0, 2), 'nachfrage-vorbereiten.js');
const nachfrageSchleife = schleife('Nachfragen einzeln abfragen', P(1, 2));
const geminiNachfrage = gemini('Gemini: Nachfrage', P(2, 2, UNTEN));
const einordnungVollstaendig = code('Einordnung vollständig', P(3, 2), 'einordnung-vollstaendig.js');
const einordnungVollOk = wenn('Einordnung vollständig?', P(4, 2));
const meldenEinordnung = melden('Melden: Einordnung fertig', P(5, 2));
const gruppierungVorbereiten = code('Gruppierung vorbereiten', P(6, 2), 'gruppierung-vorbereiten.js');
const geminiGruppierung = gemini('Gemini: Gruppierung', P(7, 2));
const buendeln = code('Probleme bilden', P(8, 2), 'buendeln.js');
const buendelungOk = wenn('Probleme gültig?', P(9, 2));
const buendelDa = wenn('Probleme vorhanden?', P(10, 2), '={{ $json.hatBuendel }}');
const meldenKeine = melden('Melden: Keine Probleme', P(11, 2, UNTEN));

// Zeile 4: Aufbereitung, Freigabe, Bericht
const meldenBuendelung = melden('Melden: Gruppierung fertig', P(0, 3));
const aufbereitungVorbereiten = code('Aufbereitung vorbereiten', P(1, 3), 'aufbereitung-vorbereiten.js');
const aufbereitungSchleife = schleife('Problem-Blöcke einzeln abfragen', P(2, 3));
const meldenBlock = melden('Melden: Block', P(3, 3, UNTEN));
const pauseBlock = pause('Pause vor Zusammenfassung', P(4, 3, UNTEN), "$('Problem-Blöcke einzeln abfragen').item.json.pause");
const geminiAufbereitung = gemini('Gemini: Zusammenfassung', P(5, 3, UNTEN), "$('Problem-Blöcke einzeln abfragen').item.json.anfrage");
const aufbereitungAuswerten = code('Aufbereitung auswerten', P(3, 3), 'aufbereitung-auswerten.js');
const meldenWartet = melden('Melden: Wartet auf Freigabe', P(4, 3), '={{ JSON.stringify({ ...$json.meldung, daten: { ...$json.meldung.daten, resumeUrl: $execution.resumeUrl } }) }}');
const warten = neu('Warten auf Freigabe', 'n8n-nodes-base.wait', 1.1, P(5, 3), { resume: 'webhook', httpMethod: 'POST', options: {} }, { webhookId: uuid('wait-beschwerde-radar') });
const bericht = code('Bericht erstellen', P(6, 3), 'bericht-erstellen.js');
const berichtOk = wenn('Bericht gültig?', P(7, 3));
const protokollDatei = neu('Protokoll als Datei', 'n8n-nodes-base.convertToFile', 1.1, P(8, 3), { operation: 'toBinary', sourceProperty: 'protokollBase64', binaryPropertyName: 'data', options: { fileName: '={{ $json.protokollName }}' } });
const protokollSpeichern = neu('Protokoll speichern', 'n8n-nodes-base.readWriteFile', 1, P(9, 3), { operation: 'write', fileName: "={{ $('Bericht erstellen').first().json.protokollPfad }}", dataPropertyName: 'data', options: {} }, { onError: 'continueRegularOutput' });
// Der Datei-Knoten verwirft die Daten des Eintrags; dieser Knoten holt sie für die zweite Datei zurück.
const berichtZurueck = neu('Bericht vorbereiten', 'n8n-nodes-base.code', 2, P(10, 3), { jsCode: "return [{ json: $('Bericht erstellen').first().json }];" });
const berichtDatei = neu('Bericht als Datei', 'n8n-nodes-base.convertToFile', 1.1, P(11, 3), { operation: 'toBinary', sourceProperty: 'berichtBase64', binaryPropertyName: 'data', options: { fileName: '={{ $json.berichtName }}' } });

// Zeile 5: Abschluss und Fehler
const berichtSpeichern = neu('Bericht speichern', 'n8n-nodes-base.readWriteFile', 1, P(0, 4), { operation: 'write', fileName: "={{ $('Bericht erstellen').first().json.berichtPfad }}", dataPropertyName: 'data', options: {} }, { onError: 'continueRegularOutput' });
const meldenFertig = melden(
  'Melden: Fertig',
  P(1, 4),
  "={{ JSON.stringify({ ...$('Bericht erstellen').first().json.meldung, daten: { ...$('Bericht erstellen').first().json.meldung.daten, protokollDatei: $('Protokoll speichern').first().json.error ? null : $('Bericht erstellen').first().json.protokollPfad, berichtDatei: $json.error ? null : $('Bericht erstellen').first().json.berichtPfad } }) }}",
  "={{ $('Bericht erstellen').first().json.callbackUrl }}",
);
const meldenFehler = melden('Melden: Fehler', P(5, 4));

// Verbindungen
verbinde(webhook, eingabe);
verbinde(eingabe, eingabeOk);
verbinde(eingabeOk, meldenEingang, 0);
verbinde(eingabeOk, meldenFehler, 1);
verbinde(meldenEingang, nhtsa);
verbinde(nhtsa, abrufAuswerten);
verbinde(abrufAuswerten, liveDa);
verbinde(liveDa, cacheSpeichern, 0);
verbinde(liveDa, cacheNoetig, 1);
verbinde(cacheSpeichern, bereit);
verbinde(cacheNoetig, cacheLesen, 0);
verbinde(cacheNoetig, meldenFehler, 1);
verbinde(cacheLesen, cacheAuswerten);
verbinde(cacheAuswerten, cacheOk);
verbinde(cacheOk, bereit, 0);
verbinde(cacheOk, meldenFehler, 1);
verbinde(bereit, meldenAbruf);
verbinde(meldenAbruf, rueckrufeAbrufen);
verbinde(rueckrufeAbrufen, rueckrufeAuswerten);
verbinde(rueckrufeAuswerten, meldenRueckrufe);
verbinde(meldenRueckrufe, pakete);
verbinde(pakete, paketSchleife);
verbinde(paketSchleife, meldenPaket, 1);
verbinde(meldenPaket, pausePaket);
verbinde(pausePaket, geminiEinordnung);
verbinde(geminiEinordnung, paketSchleife);
verbinde(paketSchleife, einordnungAuswerten, 0);
verbinde(einordnungAuswerten, einordnungOk);
verbinde(einordnungOk, nachfrageNoetig, 0);
verbinde(einordnungOk, meldenFehler, 1);
verbinde(nachfrageNoetig, nachfrageVorbereiten, 0);
verbinde(nachfrageNoetig, einordnungVollstaendig, 1);
verbinde(nachfrageVorbereiten, nachfrageSchleife);
verbinde(nachfrageSchleife, geminiNachfrage, 1);
verbinde(geminiNachfrage, nachfrageSchleife);
verbinde(nachfrageSchleife, einordnungVollstaendig, 0);
verbinde(einordnungVollstaendig, einordnungVollOk);
verbinde(einordnungVollOk, meldenEinordnung, 0);
verbinde(einordnungVollOk, meldenFehler, 1);
verbinde(meldenEinordnung, gruppierungVorbereiten);
verbinde(gruppierungVorbereiten, geminiGruppierung);
verbinde(geminiGruppierung, buendeln);
verbinde(buendeln, buendelungOk);
verbinde(buendelungOk, buendelDa, 0);
verbinde(buendelungOk, meldenFehler, 1);
verbinde(buendelDa, meldenBuendelung, 0);
verbinde(buendelDa, meldenKeine, 1);
verbinde(meldenBuendelung, aufbereitungVorbereiten);
verbinde(aufbereitungVorbereiten, aufbereitungSchleife);
verbinde(aufbereitungSchleife, meldenBlock, 1);
verbinde(meldenBlock, pauseBlock);
verbinde(pauseBlock, geminiAufbereitung);
verbinde(geminiAufbereitung, aufbereitungSchleife);
verbinde(aufbereitungSchleife, aufbereitungAuswerten, 0);
verbinde(aufbereitungAuswerten, meldenWartet);
verbinde(meldenWartet, warten);
verbinde(warten, bericht);
verbinde(meldenKeine, bericht);
verbinde(bericht, berichtOk);
verbinde(berichtOk, protokollDatei, 0);
verbinde(berichtOk, meldenFehler, 1);
verbinde(protokollDatei, protokollSpeichern);
verbinde(protokollSpeichern, berichtZurueck);
verbinde(berichtZurueck, berichtDatei);
verbinde(berichtDatei, berichtSpeichern);
verbinde(berichtSpeichern, meldenFertig);

// Notizen im Editor, je eine über jeder Zeile
const notiz = (name, position, breite, hoehe, text, farbe = 7) => neu(name, 'n8n-nodes-base.stickyNote', 1, position, { content: text, height: hoehe, width: breite, color: farbe });
notiz('Notiz Überblick', [200, -520], 1500, 250,
  '## Honberg Insight (Honberg Motors, Cockpit- und HMI-Design)\n' +
  'NHTSA-Beschwerden abrufen, mit Gemini einordnen und zu Problemen zusammenfassen, Zusammenfassung mit Quellen und mögliche Rückrufe ergänzen, **Nutzer gibt frei**, Bericht und Protokoll schreiben.\n\n' +
  'Der Ablauf steht in Zeilen: **1** Abruf, **2** Rückrufe und Einordnung, **3** Gruppierung und Probleme, **4** Aufbereitung, Freigabe und Bericht, **5** Abschluss und Fehler. ' +
  'Jeder Schritt meldet seinen Stand über **Melden: …** an das Dashboard. Gemini braucht `GEMINI_API_KEY` in der `.env`.\n' +
  'Der Workflow wird mit `npm run workflow` aus `n8n/code` und `src/gemeinsam/radar.ts` erzeugt. Änderungen dort machen, nicht hier.');
notiz('Notiz Zwischenspeicher', [P(7, 0)[0] - 20, P(0, 0, UNTEN)[1] + 120], 1000, 130, '## Zwischenspeicher\nGelingt der Abruf, wird er lokal gespeichert (Ordner `cache/`). Fällt die NHTSA aus, nutzt der Workflow den letzten Abruf, und das Dashboard zeigt „Zwischengespeicherte Daten vom …“.', 5);
notiz('Notiz Einordnung', [P(0, 1)[0], P(0, 1)[1] - 230], 1500, 150, '## Rückrufe und Einordnung mit Gemini\nZehn Beschwerden je Aufruf, damit die kostenlose Stufe reicht. Jedes Paket läuft einzeln in einer Schleife und wird bei Störungen bis zu fünfmal wiederholt. Jede Antwort wird gegen das Schema geprüft: Zuständigkeit (Cockpit und HMI), Problemfeld, Label. Die offiziellen Rückrufe zum Fahrzeug holt der Workflow direkt von der NHTSA.', 6);
notiz('Notiz Gruppierung', [P(0, 2)[0], P(0, 2)[1] - 230], 1500, 150, '## Gruppierung\nAusgelassene Beschwerden werden einmal nachgefragt, alles andere Unklare bricht den Lauf mit Meldung ab. Danach gruppiert Gemini ähnliche Beschwerden zu Problemen; Anzahlen und Unfälle zählt der Code. Beschwerden außerhalb des Bereichs bleiben sichtbar und lassen sich später zuordnen.', 6);
notiz('Notiz Nutzer', [P(0, 3)[0], P(0, 3)[1] - 230], 1500, 150, '## Aufbereitung und Human-in-the-Loop\nGemini schreibt je Problem eine Zusammenfassung, jeder Satz mit Quellen (NHTSA-Nummern), und schlägt mögliche Rückrufe vor. Der Code prüft Quellen und Rückrufnummern. Danach wartet der Workflow, bis im Dashboard **jedes** Probleme bestätigt oder verworfen wurde. Nur freigegebene Probleme kommen in den Bericht.', 4);

const workflow = {
  id: 'BeschwerdeRadar01',
  name: 'Honberg Insight',
  nodes: knoten,
  connections: verbindungen,
  pinData: {},
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', saveManualExecutions: true },
  active: false,
  meta: { templateCredsSetupCompleted: true },
};

writeFileSync(path.join(wurzel, 'n8n', 'workflow.json'), JSON.stringify(workflow, null, 2) + '\n', 'utf-8');
console.log(`n8n/workflow.json geschrieben: ${knoten.length} Knoten.`);
