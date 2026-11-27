// Schritt 5: Entscheidungen und Zuordnungen des Nutzers prüfen, Bericht und Protokoll erstellen. Nur bestätigte Probleme kommen in den Bericht.
const eingabe = $('Eingabe prüfen').first().json;
const bereit = $('Beschwerden bereit').first().json;
const ein = $('Einordnung vollständig').first().json;
const bn = $('Probleme bilden').first().json;
const rueckrufe = $('Rückrufe auswerten').first().json.rueckrufe;
const felder = eingabe.einstellungen.problemfelder;
const jetzt = new Date().toISOString();

let entschieden = [];
let ausgeschlossen = bn.ausgeschlossen;
let zuordnungen = [];
if (bn.hatBuendel) {
  // Probleme mit Zusammenfassung und Rückruf-Vorschlägen (Ergebnis der Aufbereitung)
  const buendel = $('Aufbereitung auswerten').first().json.buendel;
  const body = $input.first().json.body || {};
  const p = pruefeEntscheidungen(buendel, body.entscheidungen, felder);
  if (!p.ok) return fehlerErgebnis(eingabe, 'freigabe', 'Die Freigabe ist unvollständig oder ungültig: ' + p.fehler);
  const z = pruefeZuordnungen(buendel, bn.ausgeschlossen, p.entscheidungen, felder, body.zuordnungen);
  if (!z.ok) return fehlerErgebnis(eingabe, 'freigabe', 'Die Zuordnung ist ungültig: ' + z.fehler);
  const ergebnis = wendeFreigabeAn(buendel, bn.ausgeschlossen, p.entscheidungen, z.zuordnungen, jetzt);
  entschieden = ergebnis.buendel;
  ausgeschlossen = ergebnis.ausgeschlossen;
  zuordnungen = z.zuordnungen;
}

const protokoll = erstelleProtokoll({
  runId: eingabe.runId,
  modell: eingabe.modell,
  fahrzeug: eingabe.fahrzeug,
  quelle: bereit.quelle,
  einstellungen: eingabe.einstellungen,
  einordnungen: ein.einordnungen,
  buendel: entschieden,
  ausgeschlossen,
  zuordnungen,
  rueckrufe,
  jetzt,
});

const ordner = $env.PROTOKOLL_ORDNER || '.';
const base64 = (text) => Buffer.from(text, 'utf-8').toString('base64');
const z = protokoll.zusammenfassung;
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
        ereignisse: bn.hatBuendel ? [{ schritt: 'freigabe', status: 'fertig' }, { schritt: 'bericht', status: 'fertig' }] : [{ schritt: 'bericht', status: 'fertig' }],
        daten: { protokoll },
        verlauf: [
          ...(bn.hatBuendel ? [{ text: 'Freigabe erhalten: ' + z.bestaetigt + ' Probleme bestätigt, ' + z.verworfen + ' verworfen, ' + z.zugeordnet + ' Beschwerden zugeordnet.' }] : []),
          { text: 'Bericht und Prüfprotokoll erstellt und gespeichert.' },
        ],
      },
    },
  },
];
