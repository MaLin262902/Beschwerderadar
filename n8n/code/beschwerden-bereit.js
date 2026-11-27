// Schritt 1c: Live-Daten und Zwischenspeicher zusammenführen und den Abruf melden.
let cache = null;
try {
  const c = $('Cache auswerten').first().json;
  if (c && c.ok) cache = c;
} catch (e) {
  // Der Zwischenspeicher-Zweig lief nicht: Die Daten sind live.
}
const daten = cache || $('Abruf auswerten').first().json;
const eingabe = $('Eingabe prüfen').first().json;
const quelle = { art: cache ? 'cache' : 'live', abgerufenAm: daten.abgerufenAm };
const n = daten.beschwerden.length;
const { anzahl, von, bis } = eingabe.einstellungen;
const zu = n < anzahl ? (von || bis ? ' (alle aus dem gewählten Zeitraum)' : ' (mehr gibt es zu diesem Fahrzeug nicht)') : '';

return [
  {
    json: {
      ok: true,
      runId: daten.runId,
      callbackUrl: daten.callbackUrl,
      beschwerden: daten.beschwerden,
      quelle,
      meldung: {
        runId: daten.runId,
        ereignisse: [{ schritt: 'abruf', status: 'fertig' }, { schritt: 'einordnung', status: 'laeuft' }],
        daten: { quelle, anzahlBeschwerden: n },
        verlauf: [
          { text: cache ? n + ' Beschwerden aus dem Zwischenspeicher gelesen, die NHTSA war nicht erreichbar.' : n + ' Beschwerden aktuell von der NHTSA abgerufen' + zu + '.' },
          { text: 'Offizielle Rückrufe zum Fahrzeug werden abgerufen.' },
        ],
      },
    },
  },
];
