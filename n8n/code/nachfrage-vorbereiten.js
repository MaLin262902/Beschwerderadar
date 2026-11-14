// Schritt 2c: Hat Gemini Beschwerden ausgelassen, werden genau diese noch einmal abgefragt (in Paketen).
const t = $('Einordnung auswerten').first().json;
const felder = $('Eingabe prüfen').first().json.einstellungen.problemfelder;
const pakete = teileInPakete(t.fehlend, PAKETGROESSE);

return pakete.map((paket, i) => ({
  json: { runId: t.runId, paket: i + 1, von: pakete.length, anfrage: baueEinordnungsAnfrage(paket, felder) },
}));
