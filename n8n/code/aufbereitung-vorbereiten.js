// Schritt 4a: Zusammenfassung mit Quellen und mögliche Rückrufe, ein Gemini-Aufruf je Block von Problemen.
const b = $('Probleme bilden').first().json;
const rueckrufe = $('Rückrufe auswerten').first().json.rueckrufe;
const bloecke = teileInPakete(b.buendel.map(aufbereitungsSicht), BUENDEL_CHUNK);
// Pause vor jedem Aufruf wie bei der Einordnung, abhängig von der Gesamtzahl der Aufrufe dieses Laufs
const pause = pauseSekunden(schaetzeAufwand($('Beschwerden bereit').first().json.beschwerden.length).aufrufe);

return bloecke.map((block, i) => ({
  json: {
    runId: b.runId,
    callbackUrl: b.callbackUrl,
    block: i + 1,
    von: bloecke.length,
    anfrage: baueAufbereitungsAnfrage(block, rueckrufe),
    pause,
    meldung: { runId: b.runId, verlauf: [{ text: 'Gemini fasst Probleme zusammen: Block ' + (i + 1) + ' von ' + bloecke.length + ' (' + block.length + ' Probleme).' }] },
  },
}));
