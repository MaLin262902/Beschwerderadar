// Schritt 2a: Beschwerden in Pakete teilen, ein Gemini-Aufruf je Paket (schont die kostenlose Stufe).
const bereit = $('Beschwerden bereit').first().json;
const pakete = teileInPakete(bereit.beschwerden, PAKETGROESSE);

return pakete.map((paket, i) => ({
  json: { runId: bereit.runId, paket: i + 1, von: pakete.length, anfrage: baueEinordnungsAnfrage(paket) },
}));
