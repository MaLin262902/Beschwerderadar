// Schritt 0: Eingabe aus dem Webhook prüfen.
const roh = $input.first().json;
const body = roh.body || roh;
const probleme = [];

const runId = String(body.runId || '');
const callbackUrl = String(body.callbackUrl || '');
const f = body.fahrzeug || {};
const fahrzeug = { make: String(f.make || '').trim(), model: String(f.model || '').trim(), modelYear: Number(f.modelYear) };

if (!/^[\w-]{8,80}$/.test(runId)) probleme.push('Die Lauf-ID fehlt oder ist ungültig.');
// Rückmeldungen gehen nur an den eigenen Rechner (kein Weiterleiten an fremde Adressen).
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(callbackUrl)) probleme.push('Die Rückmelde-Adresse muss auf localhost zeigen.');
if (!fahrzeug.make || !fahrzeug.model || !Number.isInteger(fahrzeug.modelYear)) probleme.push('Hersteller, Modell und Baujahr werden gebraucht.');
if (!$env.GEMINI_API_KEY) probleme.push('GEMINI_API_KEY ist nicht gesetzt. Schlüssel in .env eintragen und n8n neu starten (README).');
const einst = pruefeEinstellungen(body.einstellungen);
if (!einst.ok) probleme.push(einst.fehler);

if (probleme.length > 0) {
  const text = probleme.join(' ');
  return [{ json: { ok: false, runId, callbackUrl, fehler: text, meldung: { runId, fehler: { schritt: 'abruf', meldung: text } } } }];
}

const modell = $env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const einstellungen = einst.einstellungen;
return [
  {
    json: {
      ok: true,
      runId,
      callbackUrl,
      fahrzeug,
      modell,
      einstellungen,
      // Der Zwischenspeicher liegt in der Middleware (Ordner cache/), erreichbar unter derselben Adresse wie die Rückmeldungen.
      cacheUrl: callbackUrl.replace(/\/api\/callback$/, '/api/cache/' + fahrzeugSchluessel(fahrzeug)),
      meldung: {
        runId,
        ereignisse: [{ schritt: 'abruf', status: 'laeuft' }],
        daten: { modell },
        verlauf: [
          { text: 'n8n hat den Lauf übernommen: ' + fahrzeug.make + ' ' + fahrzeug.model + ' ' + fahrzeug.modelYear + ', bis zu ' + einstellungen.anzahl + ' Beschwerden' + (einstellungen.von || einstellungen.bis ? ' (Zeitraum ' + (einstellungen.von || 'Anfang') + ' bis ' + (einstellungen.bis || 'heute') + ')' : '') + ', ' + einstellungen.problemfelder.length + ' Problemfelder.' },
          { text: 'Beschwerden werden bei der NHTSA abgerufen.' },
        ],
      },
    },
  },
];
