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
const radarJs = transformSync(lies('src', 'gemeinsam', 'radar.ts'), { loader: 'ts', format: 'esm' })
  .code.replace(/^export\s+(?=(const|function|let)\b)/gm, '')
  .replace(/^export\s*\{[^}]*\};?\s*$/gm, '');
const helfer = lies('n8n', 'code', '_helfer.js');

const RADAR_NAMEN = [...radarJs.matchAll(/^(?:const|function)\s+([A-Za-z_]\w*)/gm)].map((m) => m[1]);
const HELFER_NAMEN = ['fehlerErgebnis', 'geminiDaten', 'baueEinordnungsAnfrage'];

/** Code eines Knotens: Fachlogik und Hilfsfunktionen nur, wenn der Knoten sie benutzt, dann der Knoten selbst. */
function codeFuer(datei) {
  const koerper = lies('n8n', 'code', datei);
  const nutzt = (text, namen) => namen.some((n) => new RegExp(`\\b${n}\\b`).test(text));
  const mitHelfer = nutzt(koerper, HELFER_NAMEN);
  // Die Hilfsfunktionen benutzen selbst Fachlogik (zum Beispiel die Kategorien)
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
const gemini = (name, position) =>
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
      jsonBody: '={{ JSON.stringify($json.anfrage) }}',
      options: { timeout: 90000 },
    },
    // Bei Fehlern (Zeitüberschreitung, 429, 5xx, Überlastung) bis zu fünfmal versuchen, dann übernimmt der Auswerte-Knoten mit einer klaren Meldung.
    { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000, onError: 'continueRegularOutput' },
  );

const NHTSA = "($env.NHTSA_BASE_URL || 'https://api.nhtsa.gov')";
const NHTSA_URL = `={{ ${NHTSA} + '/complaints/complaintsByVehicle?make=' + encodeURIComponent($('Eingabe prüfen').first().json.fahrzeug.make) + '&model=' + encodeURIComponent($('Eingabe prüfen').first().json.fahrzeug.model) + '&modelYear=' + $('Eingabe prüfen').first().json.fahrzeug.modelYear }}`;

// ---------- Ablauf ----------

const Y = 300;
const X = (i) => 240 + i * 280;

const webhook = neu('Webhook Beschwerden', 'n8n-nodes-base.webhook', 2, [X(0), Y], { httpMethod: 'POST', path: 'beschwerde-radar', responseMode: 'onReceived', options: {} }, { webhookId: uuid('webhook-beschwerde-radar') });
const eingabe = code('Eingabe prüfen', [X(1), Y], 'eingabe-pruefen.js');
const eingabeOk = wenn('Eingabe gültig?', [X(2), Y]);
const meldenEingang = melden('Melden: Eingang', [X(3), Y - 100]);

const nhtsa = neu('NHTSA: Beschwerden abrufen', 'n8n-nodes-base.httpRequest', 4.2, [X(4), Y - 100], { method: 'GET', url: NHTSA_URL, options: { timeout: 30000 } }, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
const abrufAuswerten = code('Abruf auswerten', [X(5), Y - 100], 'abruf-auswerten.js');
const liveDa = wenn('Live-Daten?', [X(6), Y - 100], '={{ $json.live }}');
const cacheSpeichern = neu('Cache speichern', 'n8n-nodes-base.httpRequest', 4.2, [X(7), Y - 220], { method: 'POST', url: '={{ $json.cacheUrl }}', sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.cacheBody) }}', options: { timeout: 10000 } }, { onError: 'continueRegularOutput' });
const cacheNoetig = wenn('Zwischenspeicher nötig?', [X(7), Y + 40], '={{ $json.nachCache }}');
const cacheLesen = neu('Cache lesen', 'n8n-nodes-base.httpRequest', 4.2, [X(8), Y + 40], { method: 'GET', url: '={{ $json.cacheUrl }}', options: { timeout: 10000 } }, { onError: 'continueRegularOutput' });
const cacheAuswerten = code('Cache auswerten', [X(9), Y + 40], 'cache-auswerten.js');
const cacheOk = wenn('Zwischenspeicher gültig?', [X(10), Y + 40]);

const bereit = code('Beschwerden bereit', [X(11), Y - 160], 'beschwerden-bereit.js');
const meldenAbruf = melden('Melden: Abruf fertig', [X(12), Y - 160]);
const pakete = code('Pakete bilden', [X(13), Y - 160], 'pakete-bilden.js');
const geminiEinordnung = gemini('Gemini: Einordnung', [X(14) + 100, Y - 20]);
// n8n prüft bei „Wiederholen“ nur das erste Ergebnis eines Knotens. Läuft jedes Paket als eigener Durchlauf, wird jedes einzeln wiederholt.
const schleife = (name, position) => neu(name, 'n8n-nodes-base.splitInBatches', 3, position, { batchSize: 1, options: {} });
const paketSchleife = schleife('Pakete einzeln abfragen', [X(14), Y - 160]);
const nachfrageSchleife = schleife('Nachfragen einzeln abfragen', [X(19), Y + 20]);
const einordnungAuswerten = code('Einordnung auswerten', [X(15), Y - 160], 'einordnung-auswerten.js');
const einordnungOk = wenn('Einordnung gültig?', [X(16), Y - 160]);
const nachfrageNoetig = wenn('Nachfrage nötig?', [X(17), Y - 160], '={{ $json.teilweise }}');
const nachfrageVorbereiten = code('Nachfrage vorbereiten', [X(18), Y + 20], 'nachfrage-vorbereiten.js');
const geminiNachfrage = gemini('Gemini: Nachfrage', [X(19) + 100, Y + 160]);
const einordnungVollstaendig = code('Einordnung vollständig', [X(20), Y - 160], 'einordnung-vollstaendig.js');
const einordnungVollOk = wenn('Einordnung vollständig?', [X(21), Y - 160]);
const meldenEinordnung = melden('Melden: Einordnung fertig', [X(22), Y - 160]);
const gruppierungVorbereiten = code('Gruppierung vorbereiten', [X(23), Y - 160], 'gruppierung-vorbereiten.js');
const geminiGruppierung = gemini('Gemini: Gruppierung', [X(24), Y - 160]);
const buendeln = code('Bündeln', [X(25), Y - 160], 'buendeln.js');
const buendelungOk = wenn('Bündelung gültig?', [X(26), Y - 160]);
const buendelDa = wenn('Bündel vorhanden?', [X(27), Y - 160], '={{ $json.hatBuendel }}');
const meldenWartet = melden('Melden: Wartet auf Freigabe', [X(28), Y - 260], '={{ JSON.stringify({ ...$json.meldung, daten: { ...$json.meldung.daten, resumeUrl: $execution.resumeUrl } }) }}');
const warten = neu('Warten auf Freigabe', 'n8n-nodes-base.wait', 1.1, [X(29), Y - 260], { resume: 'webhook', httpMethod: 'POST', options: {} }, { webhookId: uuid('wait-beschwerde-radar') });
const meldenKeine = melden('Melden: Keine Bündel', [X(28), Y + 40]);

const bericht = code('Bericht erstellen', [X(30), Y - 160], 'bericht-erstellen.js');
const berichtOk = wenn('Bericht gültig?', [X(31), Y - 160]);
const protokollDatei = neu('Protokoll als Datei', 'n8n-nodes-base.convertToFile', 1.1, [X(32), Y - 220], { operation: 'toBinary', sourceProperty: 'protokollBase64', binaryPropertyName: 'data', options: { fileName: '={{ $json.protokollName }}' } });
const protokollSpeichern = neu('Protokoll speichern', 'n8n-nodes-base.readWriteFile', 1, [X(33), Y - 220], { operation: 'write', fileName: "={{ $('Bericht erstellen').first().json.protokollPfad }}", dataPropertyName: 'data', options: {} }, { onError: 'continueRegularOutput' });
// Der Datei-Knoten verwirft die Daten des Eintrags; dieser Knoten holt sie für die zweite Datei zurück.
const berichtZurueck = neu('Bericht vorbereiten', 'n8n-nodes-base.code', 2, [X(34), Y - 220], { jsCode: "return [{ json: $('Bericht erstellen').first().json }];" });
const berichtDatei = neu('Bericht als Datei', 'n8n-nodes-base.convertToFile', 1.1, [X(35), Y - 220], { operation: 'toBinary', sourceProperty: 'berichtBase64', binaryPropertyName: 'data', options: { fileName: '={{ $json.berichtName }}' } });
const berichtSpeichern = neu('Bericht speichern', 'n8n-nodes-base.readWriteFile', 1, [X(36), Y - 220], { operation: 'write', fileName: "={{ $('Bericht erstellen').first().json.berichtPfad }}", dataPropertyName: 'data', options: {} }, { onError: 'continueRegularOutput' });
const meldenFertig = melden(
  'Melden: Fertig',
  [X(37), Y - 220],
  "={{ JSON.stringify({ ...$('Bericht erstellen').first().json.meldung, daten: { ...$('Bericht erstellen').first().json.meldung.daten, protokollDatei: $('Protokoll speichern').first().json.error ? null : $('Bericht erstellen').first().json.protokollPfad, berichtDatei: $json.error ? null : $('Bericht erstellen').first().json.berichtPfad } }) }}",
  "={{ $('Bericht erstellen').first().json.callbackUrl }}",
);

const meldenFehler = melden('Melden: Fehler', [X(11), Y + 300]);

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
verbinde(meldenAbruf, pakete);
verbinde(pakete, paketSchleife);
verbinde(paketSchleife, geminiEinordnung, 1);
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
verbinde(buendelDa, meldenWartet, 0);
verbinde(buendelDa, meldenKeine, 1);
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

// Notizen im Editor
const notiz = (name, position, breite, hoehe, text, farbe = 7) => neu(name, 'n8n-nodes-base.stickyNote', 1, position, { content: text, height: hoehe, width: breite, color: farbe });
notiz('Notiz Überblick', [X(0), Y - 560], 1300, 230,
  '## Beschwerde-Radar (Honberg Motors, HMI-Entwicklung)\nNHTSA-Beschwerden abrufen, mit Gemini einordnen, zu Bündeln zusammenfassen, **Mensch gibt frei**, Bericht und Protokoll schreiben.\n\n' +
  'Jeder Schritt meldet seinen Stand über **Melden: …** an das Dashboard. Gemini braucht `GEMINI_API_KEY` in der `.env`.\n' +
  'Der Workflow wird mit `npm run workflow` aus `n8n/code` und `src/gemeinsam/radar.ts` erzeugt. Änderungen dort machen, nicht hier.');
notiz('Notiz Zwischenspeicher', [X(6), Y + 150], 900, 120, '## Zwischenspeicher\nGelingt der Abruf, wird er lokal gespeichert (Ordner `cache/`). Fällt die NHTSA aus, nutzt der Workflow den letzten Abruf, und das Dashboard zeigt „Zwischengespeicherte Daten vom …“.', 5);
notiz('Notiz Mensch', [X(28), Y - 410], 640, 110, '## Human-in-the-Loop\nDer Workflow wartet hier, bis im Dashboard **jedes** Bündel bestätigt, geändert oder verworfen wurde. Nur freigegebene Bündel kommen in den Bericht.', 4);
notiz('Notiz Einordnung', [X(13), Y - 330], 640, 110, '## Einordnung und Bündelung mit Gemini\nZehn Beschwerden je Aufruf, damit die kostenlose Stufe reicht. Jede Antwort wird gegen das Schema geprüft. Ausgelassene Beschwerden werden einmal nachgefragt, alles andere Unklare bricht den Lauf mit Meldung ab. Danach gruppiert Gemini ähnliche Probleme zu Bündeln; Anzahlen und Unfälle zählt der Code.', 6);

const workflow = {
  id: 'BeschwerdeRadar01',
  name: 'Beschwerde-Radar',
  nodes: knoten,
  connections: verbindungen,
  pinData: {},
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', saveManualExecutions: true },
  active: false,
  meta: { templateCredsSetupCompleted: true },
};

writeFileSync(path.join(wurzel, 'n8n', 'workflow.json'), JSON.stringify(workflow, null, 2) + '\n', 'utf-8');
console.log(`n8n/workflow.json geschrieben: ${knoten.length} Knoten.`);
