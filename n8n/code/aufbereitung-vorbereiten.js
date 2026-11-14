// Schritt 4a: Zusammenfassung mit Quellen und mögliche Rückrufe, ein Gemini-Aufruf je Block von Bündeln.
const b = $('Bündeln').first().json;
const rueckrufe = $('Rückrufe auswerten').first().json.rueckrufe;
const bloecke = teileInPakete(b.buendel.map(aufbereitungsSicht), BUENDEL_CHUNK);

return bloecke.map((block, i) => ({
  json: {
    runId: b.runId,
    callbackUrl: b.callbackUrl,
    block: i + 1,
    von: bloecke.length,
    anfrage: baueAufbereitungsAnfrage(block, rueckrufe),
    meldung: { runId: b.runId, verlauf: [{ text: 'Gemini fasst Bündel zusammen: Block ' + (i + 1) + ' von ' + bloecke.length + ' (' + block.length + ' Bündel).' }] },
  },
}));
