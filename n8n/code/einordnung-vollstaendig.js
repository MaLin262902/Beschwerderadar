// Schritt 2d: Einordnung vollständig machen. Fehlt auch nach der Nachfrage eine Beschwerde, ist das ein Fehler; es wird nichts geraten.
const bereit = $('Beschwerden bereit').first().json;
const teil = $('Einordnung auswerten').first().json;
let einordnungen = [...teil.einordnungen];

if (teil.teilweise) {
  const nachfragen = $('Nachfrage vorbereiten').all();
  const antworten = $input.all();
  if (antworten.length !== nachfragen.length) {
    return fehlerErgebnis(bereit, 'einordnung', 'Gemini hat ' + antworten.length + ' von ' + nachfragen.length + ' Nachfragen beantwortet.');
  }
  const teile = teileInPakete(teil.fehlend, PAKETGROESSE);
  for (let i = 0; i < nachfragen.length; i++) {
    const g = geminiDaten(antworten[i].json);
    if (g.fehler) return fehlerErgebnis(bereit, 'einordnung', 'Auch die zweite Runde war nicht erfolgreich: ' + g.fehler);
    const p = pruefeEinordnungen(teile[i], g.daten);
    if (!p.ok) return fehlerErgebnis(bereit, 'einordnung', 'Auch die Nachfrage zu ausgelassenen Beschwerden war nicht eindeutig: ' + p.fehler);
    einordnungen.push(...p.einordnungen);
  }
}

// Jede der abgerufenen Beschwerden muss genau einmal eingeordnet sein; die Reihenfolge ist die des Abrufs.
const nachNummer = new Map(einordnungen.map((e) => [e.odiNumber, e]));
const fehlt = bereit.beschwerden.filter((b) => !nachNummer.has(b.odiNumber));
if (fehlt.length > 0 || einordnungen.length !== bereit.beschwerden.length) {
  return fehlerErgebnis(bereit, 'einordnung', 'Für ' + fehlt.length + ' Beschwerden liegt keine Einordnung vor: ' + fehlt.slice(0, 4).map((b) => b.odiNumber).join(', ') + '.');
}
einordnungen = bereit.beschwerden.map((b) => nachNummer.get(b.odiNumber));

const anzahlBedienprobleme = einordnungen.filter((e) => e.bedienproblem).length;
return [
  {
    json: {
      ok: true,
      runId: bereit.runId,
      callbackUrl: bereit.callbackUrl,
      einordnungen,
      anzahlBedienprobleme,
      nachgefragt: teil.teilweise ? teil.fehlend.length : 0,
      meldung: {
        runId: bereit.runId,
        ereignisse: [{ schritt: 'einordnung', status: 'fertig' }, { schritt: 'buendelung', status: 'laeuft' }],
        daten: { anzahlBedienprobleme },
      },
    },
  },
];
