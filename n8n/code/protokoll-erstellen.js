// Schritt 7: Prüfprotokoll aus Prüfung, Befunden und den Entscheidungen des Menschen zusammenstellen.
// Kommt der Lauf hier ohne Befunde an, wurde die Freigabe übersprungen.
const eingabe = $('Eingabe prüfen').first().json;
const pruefung = $('Prüfung auswerten').first().json;
const hatVerstoesse = pruefung.hatVerstoesse;

let befunde = [];
let referenzfall = null;
let entscheidungen = [];
if (hatVerstoesse) {
  befunde = $('Risikostufen vergeben').first().json.befunde;
  referenzfall = $('Rückrufe zuordnen').first().json.referenzfall;
  const body = $input.first().json.body || {};
  entscheidungen = Array.isArray(body.entscheidungen) ? body.entscheidungen : [];
}

const probleme = [];
for (const b of befunde) {
  const e = entscheidungen.filter((x) => x && x.befundId === b.id);
  if (e.length !== 1 || !['bestaetigt', 'verworfen'].includes(e[0].entscheidung)) probleme.push('Für "' + b.vorgabe + '" liegt keine eindeutige Entscheidung vor.');
}
if (probleme.length > 0) return fehlerErgebnis(eingabe, 'freigabe', probleme.join(' '));

const jetzt = new Date().toISOString();
const entschieden = befunde.map((b) => ({ ...b, entscheidung: entscheidungen.find((x) => x.befundId === b.id).entscheidung, entschiedenAm: jetzt }));

// Abgleich mit den im Cockpit Lab eingebauten Fehlern. Die Angabe kam nie an die KI.
const visuell = (id) => (KATALOG.find((k) => k.id === id) || {}).pruefbarkeit !== 'nicht-visuell';
const eingebautVisuell = eingabe.eingebaut.filter(visuell);
const gefundeneIds = befunde.map((b) => b.vorgabeId);
const abgleich = {
  eingebaut: eingebautVisuell,
  gefunden: eingebautVisuell.filter((id) => gefundeneIds.includes(id)),
  verpasst: eingebautVisuell.filter((id) => !gefundeneIds.includes(id)),
  zusaetzlich: gefundeneIds.filter((id) => !eingabe.eingebaut.includes(id)),
  nichtPruefbar: eingabe.eingebaut.filter((id) => !visuell(id)),
};

const protokoll = {
  runId: eingabe.runId,
  erstellt: jetzt,
  modell: eingabe.modell,
  beschreibung: eingabe.beschreibung,
  vorgaben: pruefung.vorgaben,
  befunde: entschieden,
  referenzfall,
  abgleich,
  zusammenfassung: {
    befunde: entschieden.length,
    bestaetigt: entschieden.filter((b) => b.entscheidung === 'bestaetigt').length,
    verworfen: entschieden.filter((b) => b.entscheidung === 'verworfen').length,
  },
};

const ereignisse = hatVerstoesse
  ? [{ schritt: 'freigabe', status: 'fertig' }, { schritt: 'fertig', status: 'fertig' }]
  : [{ schritt: 'fertig', status: 'fertig' }];

return [
  {
    json: {
      ok: true,
      runId: eingabe.runId,
      callbackUrl: eingabe.callbackUrl,
      protokoll,
      // Als Base64 für den Knoten "Protokoll als Datei"; die Datei enthält genau das Protokoll.
      protokollBase64: Buffer.from(JSON.stringify(protokoll, null, 2), 'utf-8').toString('base64'),
      dateiname: 'protokoll-' + eingabe.runId + '.json',
      dateipfad: ($env.PROTOKOLL_ORDNER || '.') + '/protokoll-' + eingabe.runId + '.json',
      meldung: { runId: eingabe.runId, ereignisse, daten: { protokoll } },
    },
  },
];
