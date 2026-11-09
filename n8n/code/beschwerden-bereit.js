// Schritt 1c: Live-Daten und Zwischenspeicher zusammenführen und den Abruf melden.
let cache = null;
try {
  const c = $('Cache auswerten').first().json;
  if (c && c.ok) cache = c;
} catch (e) {
  // Der Zwischenspeicher-Zweig lief nicht: Die Daten sind live.
}
const daten = cache || $('Abruf auswerten').first().json;
const quelle = { art: cache ? 'cache' : 'live', abgerufenAm: daten.abgerufenAm };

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
        daten: { quelle, anzahlBeschwerden: daten.beschwerden.length },
      },
    },
  },
];
