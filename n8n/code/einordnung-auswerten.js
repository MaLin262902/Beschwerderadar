// Schritt 2b: Jede Paket-Antwort gegen das Schema prüfen. Ist etwas nicht eindeutig (unbekannte Kategorie, Widerspruch, doppelte Beschwerde),
// bricht der Lauf mit klarer Meldung ab. Fehlende Beschwerden sind der eine Fall, der nachgefragt wird (Knoten "Nachfrage vorbereiten").
const bereit = $('Beschwerden bereit').first().json;
const pakete = $('Pakete bilden').all();
const antworten = $input.all();

if (antworten.length !== pakete.length) {
  return fehlerErgebnis(bereit, 'einordnung', 'Gemini hat ' + antworten.length + ' von ' + pakete.length + ' Paketen beantwortet.');
}

const teile = teileInPakete(bereit.beschwerden, PAKETGROESSE);
const einordnungen = [];
const fehlend = [];
for (let i = 0; i < pakete.length; i++) {
  const g = geminiDaten(antworten[i].json);
  if (g.fehler) return fehlerErgebnis(bereit, 'einordnung', 'Paket ' + (i + 1) + ' von ' + pakete.length + ': ' + g.fehler);
  const t = pruefeEinordnungenTeil(teile[i], g.daten);
  if (t.fehler) {
    const geliefert = ((g.daten && g.daten.einordnungen) || []).map((e) => (e ? e.odiNumber : '?')).join(', ');
    return fehlerErgebnis(
      bereit,
      'einordnung',
      'Die KI-Antwort zu Paket ' + (i + 1) + ' von ' + pakete.length + ' entspricht nicht dem Schema: ' + t.fehler +
        ' Erwartet: ' + teile[i].map((b) => b.odiNumber).join(', ') + '. Geliefert: ' + geliefert + '.',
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
    },
  },
];
