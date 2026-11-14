// Schritt 2b: Jede Paket-Antwort gegen das Schema prüfen. Ist etwas nicht eindeutig (unbekanntes Problemfeld, Widerspruch, doppelte Beschwerde),
// bricht der Lauf mit klarer Meldung ab. Ausgelassene Beschwerden und ausgefallene Aufrufe werden in einer zweiten Runde nachgefragt (Knoten "Nachfrage vorbereiten").
const bereit = $('Beschwerden bereit').first().json;
const felder = $('Eingabe prüfen').first().json.einstellungen.problemfelder;
const pakete = $('Pakete bilden').all();
const antworten = $input.all();

if (antworten.length !== pakete.length) {
  return fehlerErgebnis(bereit, 'einordnung', 'Gemini hat ' + antworten.length + ' von ' + pakete.length + ' Paketen beantwortet.');
}

const teile = teileInPakete(bereit.beschwerden, PAKETGROESSE);
const einordnungen = [];
const fehlend = [];
let beispiel = null;
for (let i = 0; i < pakete.length; i++) {
  const g = geminiDaten(antworten[i].json);
  if (g.fehler) {
    // Ausfall oder Überlastung von Gemini ist kein Fehler der Antwort: Das ganze Paket geht in die zweite Runde (Nachfrage mit eigenen Wiederholungen).
    if (/Aufruf fehlgeschlagen|keine Antwort/.test(g.fehler)) {
      fehlend.push(...teile[i].map((b) => b.odiNumber));
      continue;
    }
    return fehlerErgebnis(bereit, 'einordnung', 'Paket ' + (i + 1) + ' von ' + pakete.length + ': ' + g.fehler);
  }
  if (!beispiel) beispiel = { anfrage: pakete[i].json.anfrage, antwort: g.daten };
  const t = pruefeEinordnungenTeil(teile[i], g.daten, felder);
  if (t.fehler) {
    return fehlerErgebnis(
      bereit,
      'einordnung',
      'Die KI-Antwort zu Paket ' + (i + 1) + ' von ' + pakete.length + ' entspricht nicht dem Schema: ' + t.fehler + ' Erwartet: ' + teile[i].map((b) => b.odiNumber).join(', ') + '.',
    );
  }
  einordnungen.push(...t.einordnungen);
  fehlend.push(...t.fehlend);
}

return [
  {
    json: {
      ok: true,
      teilweise: fehlend.length > 0,
      runId: bereit.runId,
      callbackUrl: bereit.callbackUrl,
      einordnungen,
      fehlend: bereit.beschwerden.filter((b) => fehlend.includes(b.odiNumber)),
      beispiel,
    },
  },
];
