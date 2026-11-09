// Schritt 3: Antwort der Inversion gegen das Schema prüfen. Jede verletzte Vorgabe braucht ein Szenario.
const eingabe = $('Eingabe prüfen').first().json;
const pruefung = $('Prüfung auswerten').first().json;
const antwort = $input.first().json;

const g = geminiDaten(antwort);
if (g.fehler) return fehlerErgebnis(eingabe, 'inversion', g.fehler);
const d = g.daten;
if (!d || !Array.isArray(d.szenarien)) return fehlerErgebnis(eingabe, 'inversion', 'Die KI-Antwort entspricht nicht dem Schema: Die Liste "szenarien" fehlt.');

const probleme = [];
const szenarien = [];
for (const id of pruefung.verstoesse) {
  const s = d.szenarien.find((x) => x && x.vorgabeId === id);
  if (!s) {
    probleme.push('Szenario zu "' + id + '" fehlt');
    continue;
  }
  if (!istText(s.titel) || !istText(s.ablauf) || !istText(s.folge)) probleme.push('Text des Szenarios zu "' + id + '" unvollständig');
  if (!istGanzzahl(s.schwere, 1, 5) || !istGanzzahl(s.wahrscheinlichkeit, 1, 5)) probleme.push('Schwere oder Wahrscheinlichkeit zu "' + id + '" nicht 1 bis 5');
  const begriffe = Array.isArray(s.suchbegriffe) ? s.suchbegriffe.filter(istText).map((t) => t.trim().toLowerCase()).slice(0, 8) : [];
  szenarien.push({
    vorgabeId: id,
    titel: String(s.titel || '').trim(),
    ablauf: String(s.ablauf || '').trim(),
    folge: String(s.folge || '').trim(),
    schwere: s.schwere,
    wahrscheinlichkeit: s.wahrscheinlichkeit,
    suchbegriffe: begriffe,
  });
}
if (probleme.length > 0) {
  return fehlerErgebnis(eingabe, 'inversion', 'Die KI-Antwort entspricht nicht dem Schema: ' + probleme.slice(0, 4).join('; ') + '.');
}

return [
  {
    json: {
      ok: true,
      runId: eingabe.runId,
      callbackUrl: eingabe.callbackUrl,
      szenarien,
      meldung: {
        runId: eingabe.runId,
        ereignisse: [{ schritt: 'inversion', status: 'fertig' }, { schritt: 'rueckrufsuche', status: 'laeuft' }],
      },
    },
  },
];
