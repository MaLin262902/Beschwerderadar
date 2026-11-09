/**
 * Erzeugt n8n/workflow.json aus den Code-Dateien in n8n/code, dem Prüfkatalog (src/cockpit/data/cards.ts) und den
 * Konstanten in src/gemeinsam/referenzfall.ts. So bleibt der Workflow mit dem Cockpit Lab im Gleichklang.
 * Aufruf: npm run workflow
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cards } from '../src/cockpit/data/cards.ts';
import { baueKatalog } from '../src/gemeinsam/katalog.ts';
import { REFERENZFALL, SUCHFAHRZEUGE } from '../src/gemeinsam/referenzfall.ts';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const codeOrdner = path.join(wurzel, 'n8n', 'code');
const lies = (datei) => readFileSync(path.join(codeOrdner, datei), 'utf-8');

const KATALOG = baueKatalog(cards);
const ids = KATALOG.map((k) => k.id);

// Schemas für die strukturierte Ausgabe von Gemini. Die Code-Knoten prüfen die Antwort zusätzlich selbst.
const SCHEMA_PRUEFUNG = {
  type: 'object',
  properties: {
    vorgaben: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', enum: ids },
          bewertung: { type: 'string', enum: ['erfuellt', 'verletzt', 'unklar'] },
          begruendung: { type: 'string' },
          beleg: { type: 'string' },
          box_2d: { type: 'array', items: { type: 'integer' } },
        },
        required: ['id', 'bewertung', 'begruendung', 'beleg'],
      },
    },
    gesamteindruck: { type: 'string' },
  },
  required: ['vorgaben', 'gesamteindruck'],
};

const SCHEMA_INVERSION = {
  type: 'object',
  properties: {
    szenarien: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          vorgabeId: { type: 'string', enum: ids },
          titel: { type: 'string' },
          ablauf: { type: 'string' },
          folge: { type: 'string' },
          schwere: { type: 'integer' },
          wahrscheinlichkeit: { type: 'integer' },
          suchbegriffe: { type: 'array', items: { type: 'string' } },
        },
        required: ['vorgabeId', 'titel', 'ablauf', 'folge', 'schwere', 'wahrscheinlichkeit', 'suchbegriffe'],
      },
    },
  },
  required: ['szenarien'],
};

const KONSTANTEN = {
  KATALOG,
  SCHEMA_PRUEFUNG,
  SCHEMA_INVERSION,
  SUCHFAHRZEUGE,
  REFERENZ: { kampagne: REFERENZFALL.kampagne, beleg: REFERENZFALL.beleg },
};

const helfer = lies('_helfer.js');

/** Code des Knotens: nur die Konstanten, die er wirklich benutzt, dann die Hilfsfunktionen, dann der Knoten selbst. */
function codeFuer(datei) {
  const koerper = lies(datei);
  const quelle = helfer + '\n' + koerper;
  const kopf = Object.entries(KONSTANTEN)
    .filter(([name]) => new RegExp(`\\b${name}\\b`).test(quelle))
    .map(([name, wert]) => `const ${name} = ${JSON.stringify(wert)};`)
    .join('\n');
  const nutztHelfer = /fehlerErgebnis|geminiDaten|istText|istGanzzahl|mappeRueckruf/.test(koerper);
  return [kopf, nutztHelfer ? helfer : '', koerper].filter(Boolean).join('\n\n');
}

// ---------- Hilfen zum Bauen der Knoten ----------

const uuid = (text) => {
  const h = createHash('md5').update(text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

const knoten = [];
const verbindungen = {};

function neu(name, type, typeVersion, position, parameters = {}, extra = {}) {
  const n = { parameters, id: uuid(name), name, type, typeVersion, position, ...extra };
  knoten.push(n);
  return name;
}

/** Verbindet Ausgang `ausgang` von `von` mit `nach`. */
function verbinde(von, nach, ausgang = 0) {
  verbindungen[von] ??= { main: [] };
  verbindungen[von].main[ausgang] ??= [];
  verbindungen[von].main[ausgang].push({ node: nach, type: 'main', index: 0 });
}

const code = (name, position, datei, extra = {}) => neu(name, 'n8n-nodes-base.code', 2, position, { jsCode: codeFuer(datei) }, extra);

const wenn = (name, position, bedingung, linkerWert = '={{ $json.ok }}') =>
  neu(name, 'n8n-nodes-base.if', 2.2, position, {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [
        { id: uuid(name + bedingung), leftValue: linkerWert, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } },
      ],
      combinator: 'and',
    },
    options: {},
  });

/** Meldung an das Dashboard (über die Middleware). Ein Fehler beim Melden beendet den Workflow nicht. */
const melden = (name, position, jsonBody = '={{ JSON.stringify($json.meldung) }}', url = '={{ $json.callbackUrl }}') =>
  neu(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    position,
    { method: 'POST', url, sendBody: true, specifyBody: 'json', jsonBody, options: { timeout: 10000 } },
    { onError: 'continueRegularOutput' },
  );

const GEMINI_URL =
  "={{ ($env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com') + '/v1beta/models/' + ($env.GEMINI_MODEL || 'gemini-3.5-flash-lite') + ':generateContent' }}";

const gemini = (name, position, anfrageAusdruck) =>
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
      jsonBody: `={{ JSON.stringify(${anfrageAusdruck}) }}`,
      options: { timeout: 90000 },
    },
    // Bei Fehlern (Zeitüberschreitung, 429, 5xx) zweimal versuchen, dann übernimmt der Auswerte-Knoten mit einer klaren Meldung.
    { retryOnFail: true, maxTries: 2, waitBetweenTries: 3000, onError: 'continueRegularOutput' },
  );

const NHTSA = "($env.NHTSA_BASE_URL || 'https://api.nhtsa.gov')";

// ---------- Ablauf ----------

const Y = 300;
const X = (i) => 240 + i * 280;

const webhook = neu('Webhook Entwurf', 'n8n-nodes-base.webhook', 2, [X(0), Y], {
  httpMethod: 'POST',
  path: 'invertix-pruefung',
  responseMode: 'onReceived',
  options: {},
}, { webhookId: uuid('webhook-invertix') });

const eingabe = code('Eingabe prüfen', [X(1), Y], 'eingabe-pruefen.js');
const eingabeOk = wenn('Eingabe gültig?', [X(2), Y], 'eingabe');
const meldenEingang = melden('Melden: Eingang', [X(3), Y - 100]);
const geminiPruefung = gemini('Gemini: Prüfung', [X(4), Y - 100], "$('Eingabe prüfen').first().json.anfrage");
const pruefungAuswerten = code('Prüfung auswerten', [X(5), Y - 100], 'pruefung-auswerten.js');
const pruefungOk = wenn('Prüfung gültig?', [X(6), Y - 100], 'pruefung');
const verstoesseDa = wenn('Verstöße vorhanden?', [X(7), Y - 100], 'verstoesse', '={{ $json.hatVerstoesse }}');

const meldenKeine = melden('Melden: Keine Befunde', [X(8), Y + 380]);
const meldenPruefungFertig = melden('Melden: Prüfung fertig', [X(8), Y - 200]);
const geminiInversion = gemini('Gemini: Inversion', [X(9), Y - 200], "$('Prüfung auswerten').first().json.anfrageInversion");
const inversionAuswerten = code('Inversion auswerten', [X(10), Y - 200], 'inversion-auswerten.js');
const inversionOk = wenn('Inversion gültig?', [X(11), Y - 200], 'inversion');
const meldenInversionFertig = melden('Melden: Inversion fertig', [X(12), Y - 200]);

const fahrzeugliste = code('Fahrzeugliste', [X(13), Y - 200], 'fahrzeugliste.js');
const nhtsaFahrzeuge = neu('NHTSA: Rückrufe je Fahrzeug', 'n8n-nodes-base.httpRequest', 4.2, [X(14), Y - 200], {
  method: 'GET',
  url: `={{ ${NHTSA} + '/recalls/recallsByVehicle?make=' + encodeURIComponent($json.make) + '&model=' + encodeURIComponent($json.model) + '&modelYear=' + $json.modelYear }}`,
  options: { timeout: 20000 },
}, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
const sammeln = code('Rückrufe sammeln', [X(15), Y - 200], 'rueckrufe-sammeln.js');
const nhtsaReferenz = neu('NHTSA: Referenzfall abrufen', 'n8n-nodes-base.httpRequest', 4.2, [X(16), Y - 200], {
  method: 'GET',
  url: `={{ ${NHTSA} + '/recalls/campaignNumber?campaignNumber=${REFERENZFALL.kampagne}' }}`,
  options: { timeout: 20000 },
}, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
const zuordnen = code('Rückrufe zuordnen', [X(17), Y - 200], 'rueckrufe-zuordnen.js');
const meldenRueckrufFertig = melden('Melden: Rückrufsuche fertig', [X(18), Y - 200]);
const risiko = code('Risikostufen vergeben', [X(19), Y - 200], 'risikostufen.js');
const meldenWartet = melden(
  'Melden: Wartet auf Freigabe',
  [X(20), Y - 200],
  '={{ JSON.stringify({ ...$json.meldung, daten: { ...$json.meldung.daten, resumeUrl: $execution.resumeUrl } }) }}',
  "={{ $('Risikostufen vergeben').first().json.callbackUrl }}",
);
const warten = neu('Warten auf Freigabe', 'n8n-nodes-base.wait', 1.1, [X(21), Y - 200], { resume: 'webhook', httpMethod: 'POST', options: {} }, { webhookId: uuid('wait-invertix') });

const protokoll = code('Protokoll erstellen', [X(22), Y + 100], 'protokoll-erstellen.js');
const protokollOk = wenn('Protokoll gültig?', [X(23), Y + 100], 'protokoll');
const alsDatei = neu('Protokoll als Datei', 'n8n-nodes-base.convertToFile', 1.1, [X(24), Y + 20], {
  operation: 'toBinary',
  sourceProperty: 'protokollBase64',
  binaryPropertyName: 'data',
  options: { fileName: '={{ $json.dateiname }}' },
});
const speichern = neu('Protokoll speichern', 'n8n-nodes-base.readWriteFile', 1, [X(25), Y + 20], {
  operation: 'write',
  fileName: "={{ $('Protokoll erstellen').first().json.dateipfad }}",
  dataPropertyName: 'data',
  options: {},
}, { onError: 'continueRegularOutput' });
const meldenFertig = melden(
  'Melden: Fertig',
  [X(26), Y + 20],
  "={{ JSON.stringify({ ...$('Protokoll erstellen').first().json.meldung, daten: { ...$('Protokoll erstellen').first().json.meldung.daten, protokollDatei: $json.error ? null : $('Protokoll erstellen').first().json.dateipfad } }) }}",
  "={{ $('Protokoll erstellen').first().json.callbackUrl }}",
);

const meldenFehler = melden('Melden: Fehler', [X(8), Y + 200]);

// Platzhalter für die spätere Ausweich-KI. Nicht verbunden und deaktiviert.
neu('Ollama (Platzhalter, deaktiviert)', 'n8n-nodes-base.httpRequest', 4.2, [X(4), Y + 380], {
  method: 'POST',
  url: "={{ ($env.OLLAMA_URL || 'http://127.0.0.1:11434') + '/api/chat' }}",
  sendBody: true,
  specifyBody: 'json',
  jsonBody: '={{ JSON.stringify({ model: $env.OLLAMA_MODEL, stream: false, messages: [] }) }}',
  options: {},
}, { disabled: true });

// Verbindungen
verbinde(webhook, eingabe);
verbinde(eingabe, eingabeOk);
verbinde(eingabeOk, meldenEingang, 0);
verbinde(eingabeOk, meldenFehler, 1);
verbinde(meldenEingang, geminiPruefung);
verbinde(geminiPruefung, pruefungAuswerten);
verbinde(pruefungAuswerten, pruefungOk);
verbinde(pruefungOk, verstoesseDa, 0);
verbinde(pruefungOk, meldenFehler, 1);
verbinde(verstoesseDa, meldenPruefungFertig, 0);
verbinde(verstoesseDa, meldenKeine, 1);
verbinde(meldenPruefungFertig, geminiInversion);
verbinde(geminiInversion, inversionAuswerten);
verbinde(inversionAuswerten, inversionOk);
verbinde(inversionOk, meldenInversionFertig, 0);
verbinde(inversionOk, meldenFehler, 1);
verbinde(meldenInversionFertig, fahrzeugliste);
verbinde(fahrzeugliste, nhtsaFahrzeuge);
verbinde(nhtsaFahrzeuge, sammeln);
verbinde(sammeln, nhtsaReferenz);
verbinde(nhtsaReferenz, zuordnen);
verbinde(zuordnen, meldenRueckrufFertig);
verbinde(meldenRueckrufFertig, risiko);
verbinde(risiko, meldenWartet);
verbinde(meldenWartet, warten);
verbinde(warten, protokoll);
verbinde(meldenKeine, protokoll);
verbinde(protokoll, protokollOk);
verbinde(protokollOk, alsDatei, 0);
verbinde(protokollOk, meldenFehler, 1);
verbinde(alsDatei, speichern);
verbinde(speichern, meldenFertig);

// Notizen im Editor
const notiz = (name, position, breite, hoehe, text, farbe = 7) =>
  neu(name, 'n8n-nodes-base.stickyNote', 1, position, { content: text, height: hoehe, width: breite, color: farbe });

notiz('Notiz Überblick', [X(0), Y - 520], 1100, 230,
  '## Invertix Review Pipeline\nEntwurf prüfen, invertieren, Rückrufe suchen, bewerten, **Mensch entscheidet**, protokollieren.\n\n' +
  'Jeder Schritt meldet seinen Stand über **Melden: …** an das Dashboard. Gemini braucht `GEMINI_API_KEY` in der `.env`.\n' +
  'Der Workflow wird mit `npm run workflow` aus `n8n/code` und dem Prüfkatalog erzeugt. Änderungen dort machen, nicht hier.');
notiz('Notiz Mensch', [X(20), Y - 330], 640, 110,
  '## Human-in-the-Loop\nDer Workflow wartet hier, bis im Dashboard **jeder** Befund bestätigt oder verworfen wurde. Ohne Entscheidung wird nichts gespeichert.', 4);
notiz('Notiz Referenzfall', [X(14), Y - 400], 600, 130,
  '## Rückrufsuche\nSuchraum: Fahrzeuge aus `SUCHFAHRZEUGE`. Ein Befund bekommt nur dann einen Rückruf, wenn mindestens zwei Suchbegriffe der KI darin vorkommen.\n' +
  `Der **Referenzfall ${REFERENZFALL.kampagne}** wird über seine Nummer abgerufen und nie als Suchtreffer ausgegeben.`, 5);
notiz('Notiz Ausweich-KI', [X(3), Y + 300], 560, 100,
  '## Ausweich-KI (noch nicht gebaut)\nPlatzhalter für Ollama, falls Gemini ausfällt. Deaktiviert und nicht verbunden.', 6);

const workflow = {
  id: 'InvertixReview01',
  name: 'Invertix Review Pipeline',
  nodes: knoten,
  connections: verbindungen,
  pinData: {},
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', saveManualExecutions: true },
  active: false,
  meta: { templateCredsSetupCompleted: true },
};

const ziel = path.join(wurzel, 'n8n', 'workflow.json');
writeFileSync(ziel, JSON.stringify(workflow, null, 2) + '\n', 'utf-8');
console.log(`n8n/workflow.json geschrieben: ${knoten.length} Knoten, ${KATALOG.length} Vorgaben im Prüfkatalog.`);
