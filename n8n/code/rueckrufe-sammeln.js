// Schritt 4b: Antworten aller Fahrzeug-Abfragen zusammenführen. Eine Kampagne erscheint bei der NHTSA mehrfach (je Modell
// und Baujahr), deshalb wird nach Kampagnennummer zusammengefasst.
const alle = $input.all();
const nachKampagne = new Map();
let fehlgeschlagen = 0;

for (const eintrag of alle) {
  const j = eintrag.json;
  if (!j || j.error || !Array.isArray(j.results)) {
    fehlgeschlagen += 1;
    continue;
  }
  for (const r of j.results) {
    if (!r || !r.NHTSACampaignNumber) continue;
    const vorhanden = nachKampagne.get(r.NHTSACampaignNumber);
    if (vorhanden) vorhanden.fahrzeuge.add([r.Make, r.Model].filter(Boolean).join(' '));
    else nachKampagne.set(r.NHTSACampaignNumber, { roh: r, fahrzeuge: new Set([[r.Make, r.Model].filter(Boolean).join(' ')]) });
  }
}

const eingabe = $('Eingabe prüfen').first().json;
const rueckrufe = [...nachKampagne.values()].map((v) => ({
  ...mappeRueckruf(v.roh, [...v.fahrzeuge].join(', ')),
  // Gesuchter Text in Kleinbuchstaben; nur für den Abgleich, nicht fürs Dashboard.
  suchtext: [v.roh.Component, v.roh.Summary, v.roh.Consequence].join(' ').toLowerCase(),
}));

return [{ json: { runId: eingabe.runId, callbackUrl: eingabe.callbackUrl, abfragen: alle.length, fehlgeschlagen, rueckrufe } }];
