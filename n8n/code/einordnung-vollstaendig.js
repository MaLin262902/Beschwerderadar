// Schritt 2d: Einordnung vollständig machen. Fehlt auch nach der Nachfrage eine Beschwerde, ist das ein Fehler; es wird nichts geraten.
const bereit = $('Beschwerden bereit').first().json;
const felder = $('Eingabe prüfen').first().json.einstellungen.problemfelder;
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
    const p = pruefeEinordnungen(teile[i], g.daten, felder);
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
// Vorschläge der KI für neue Problemfelder vereinheitlichen und auf insgesamt zehn Felder begrenzen
einordnungen = begrenzeNeueFelder(einordnungen, felder);

const anzahlBedienprobleme = einordnungen.filter((e) => e.bedienproblem).length;
const ausserhalb = einordnungen.length - anzahlBedienprobleme;
const neueFelder = [...new Set(einordnungen.filter((e) => e.vonKi).map((e) => e.kategorie))];
const verlauf = [
  verlaufMitDetail(
    'Gemini hat ' + einordnungen.length + ' Beschwerden eingeordnet: ' + anzahlBedienprobleme + ' im Bereich Cockpit und HMI, ' + ausserhalb + ' außerhalb.' +
      (teil.teilweise ? ' ' + teil.fehlend.length + ' Beschwerden mussten nachgefragt werden.' : ''),
    teil.beispiel && teil.beispiel.anfrage,
    teil.beispiel && teil.beispiel.antwort,
  ),
];
if (neueFelder.length > 0) verlauf.push({ text: 'Neue Problemfelder, die die KI vorschlägt: ' + neueFelder.join(', ') + '. Sie werden bei der Freigabe bestätigt.' });
verlauf.push({ text: 'Gemini fasst ähnliche Beschwerden zu Problemen zusammen.' });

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
        verlauf,
      },
    },
  },
];
