// Schritt 2a: Beschwerden in Pakete teilen, ein Gemini-Aufruf je Paket (schont die kostenlose Stufe).
const bereit = $('Beschwerden bereit').first().json;
const felder = $('Eingabe prüfen').first().json.einstellungen.problemfelder;
const pakete = teileInPakete(bereit.beschwerden, PAKETGROESSE);

return pakete.map((paket, i) => ({
  json: {
    runId: bereit.runId,
    callbackUrl: bereit.callbackUrl,
    paket: i + 1,
    von: pakete.length,
    anfrage: baueEinordnungsAnfrage(paket, felder),
    // Zeile fürs Systemfenster, die vor dem Aufruf gemeldet wird
    meldung: { runId: bereit.runId, verlauf: [{ text: 'Gemini ordnet Paket ' + (i + 1) + ' von ' + pakete.length + ' ein (' + paket.length + ' Beschwerden).' }] },
  },
}));
