// Schritt 5: Entscheidungen des Menschen prüfen, Bericht und Protokoll erstellen. Nur bestätigte Bündel kommen in den Bericht.
const eingabe = $('Eingabe prüfen').first().json;
const bereit = $('Beschwerden bereit').first().json;
const ein = $('Einordnung vollständig').first().json;
const b = $('Bündeln').first().json;
const jetzt = new Date().toISOString();

let entschieden = [];
if (b.hatBuendel) {
  const body = $input.first().json.body || {};
  const p = pruefeEntscheidungen(b.buendel, body.entscheidungen);
  if (!p.ok) return fehlerErgebnis(eingabe, 'freigabe', 'Die Freigabe ist unvollständig oder ungültig: ' + p.fehler);
  entschieden = entscheide(b.buendel, p.entscheidungen, jetzt);
}

const protokoll = erstelleProtokoll({
  runId: eingabe.runId,
  modell: eingabe.modell,
  fahrzeug: eingabe.fahrzeug,
  quelle: bereit.quelle,
  einordnungen: ein.einordnungen,
  buendel: entschieden,
  jetzt,
});

const ordner = $env.PROTOKOLL_ORDNER || '.';
const base64 = (text) => Buffer.from(text, 'utf-8').toString('base64');
return [
  {
    json: {
      ok: true,
      runId: eingabe.runId,
      callbackUrl: eingabe.callbackUrl,
      protokoll,
      protokollBase64: base64(JSON.stringify(protokoll, null, 2)),
      berichtBase64: base64(protokoll.bericht),
      protokollName: 'protokoll-' + eingabe.runId + '.json',
      berichtName: 'bericht-' + eingabe.runId + '.html',
      protokollPfad: ordner + '/protokoll-' + eingabe.runId + '.json',
      berichtPfad: ordner + '/bericht-' + eingabe.runId + '.html',
      meldung: {
        runId: eingabe.runId,
        ereignisse: b.hatBuendel ? [{ schritt: 'freigabe', status: 'fertig' }, { schritt: 'bericht', status: 'fertig' }] : [{ schritt: 'bericht', status: 'fertig' }],
        daten: { protokoll },
      },
    },
  },
];
