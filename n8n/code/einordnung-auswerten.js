// Schritt 2b: Jede Paket-Antwort gegen das Schema prüfen. Ist auch nur eine nicht eindeutig, bricht der Lauf mit klarer Meldung ab.
const bereit = $('Beschwerden bereit').first().json;
const pakete = $('Pakete bilden').all();
const antworten = $input.all();

if (antworten.length !== pakete.length) {
  return fehlerErgebnis(bereit, 'einordnung', 'Gemini hat ' + antworten.length + ' von ' + pakete.length + ' Paketen beantwortet.');
}

const teile = teileInPakete(bereit.beschwerden, PAKETGROESSE);
const einordnungen = [];
for (let i = 0; i < pakete.length; i++) {
  const g = geminiDaten(antworten[i].json);
  if (g.fehler) return fehlerErgebnis(bereit, 'einordnung', 'Paket ' + (i + 1) + ' von ' + pakete.length + ': ' + g.fehler);
  const p = pruefeEinordnungen(teile[i], g.daten);
  if (!p.ok) return fehlerErgebnis(bereit, 'einordnung', 'Die KI-Antwort zu Paket ' + (i + 1) + ' von ' + pakete.length + ' entspricht nicht dem Schema: ' + p.fehler);
  einordnungen.push(...p.einordnungen);
}

const anzahlBedienprobleme = einordnungen.filter((e) => e.bedienproblem).length;
return [
  {
    json: {
      ok: true,
      runId: bereit.runId,
      callbackUrl: bereit.callbackUrl,
      einordnungen,
      anzahlBedienprobleme,
      meldung: {
        runId: bereit.runId,
        ereignisse: [{ schritt: 'einordnung', status: 'fertig' }, { schritt: 'buendelung', status: 'laeuft' }],
        daten: { anzahlBedienprobleme },
      },
    },
  },
];
