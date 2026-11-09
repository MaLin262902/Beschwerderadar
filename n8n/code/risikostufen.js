// Schritt 5: Risikostufe je Befund. Schwere (1 bis 5) mal Wahrscheinlichkeit (1 bis 5):
// ab 15 kritisch, ab 9 hoch, ab 4 mittel, darunter niedrig. Ein echter Suchtreffer hebt mindestens auf "hoch".
// Der Referenzfall verändert die Stufe nie, denn er ist kein Suchergebnis.
// Direkt davor sitzt "Melden: Rückrufsuche fertig"; dessen Ausgabe ist nur die Antwort der Middleware. Die Daten stammen deshalb aus dem Zuordnen-Knoten.
const zuordnung = $('Rückrufe zuordnen').first().json;
const REIHE = ['niedrig', 'mittel', 'hoch', 'kritisch'];

const befunde = zuordnung.befunde.map((b) => {
  const punkte = b.schwere * b.wahrscheinlichkeit;
  let stufe = punkte >= 15 ? 'kritisch' : punkte >= 9 ? 'hoch' : punkte >= 4 ? 'mittel' : 'niedrig';
  let text = 'Schwere ' + b.schwere + ' mal Wahrscheinlichkeit ' + b.wahrscheinlichkeit + ' = ' + punkte;
  if (b.rueckrufStatus === 'treffer' && REIHE.indexOf(stufe) < REIHE.indexOf('hoch')) {
    stufe = 'hoch';
    text += '; passender Rückruf in der Suche gefunden, daher mindestens "hoch"';
  }
  return { ...b, risiko: stufe, risikoBegruendung: text };
});

return [
  {
    json: {
      ok: true,
      runId: zuordnung.runId,
      callbackUrl: zuordnung.callbackUrl,
      befunde,
      meldung: {
        runId: zuordnung.runId,
        // Die resumeUrl hängt der Knoten "Melden: Wartet auf Freigabe" an, denn nur dort steht $execution zur Verfügung.
        ereignisse: [{ schritt: 'bewertung', status: 'fertig' }, { schritt: 'freigabe', status: 'laeuft' }],
        daten: { befunde },
      },
    },
  },
];
