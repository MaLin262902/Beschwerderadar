// Schritt 3b: Gruppierung der KI prüfen und Bündel bilden. Anzahlen und Unfälle zählt der Code aus den NHTSA-Feldern.
// Jede Beschwerde muss genau einer Gruppe zugeordnet sein, sonst Fehler. Gruppen mit gemischten Kategorien werden nach Kategorie geteilt.
const bereit = $('Beschwerden bereit').first().json;
const ein = $('Einordnung vollständig').first().json;
const bedien = ein.einordnungen.filter((e) => e.bedienproblem);

let gruppen = [];
if (bedien.length > 0) {
  const g = geminiDaten($input.first().json);
  if (g.fehler) return fehlerErgebnis(bereit, 'buendelung', 'Gruppierung: ' + g.fehler);
  // Gemini arbeitet mit der laufenden Nr. (1 bis n), nicht mit den langen NHTSA-Nummern. Die Zuordnung zurück macht dieser Code.
  const kurz = bedien.map((e, i) => ({ ...e, odiNumber: i + 1 }));
  const p = pruefeGruppen(kurz, g.daten);
  if (!p.ok) return fehlerErgebnis(bereit, 'buendelung', 'Die KI-Antwort zur Gruppierung entspricht nicht dem Schema: ' + p.fehler);
  gruppen = p.gruppen.map((gr) => ({ label: gr.label, odiNummern: gr.odiNummern.map((n) => bedien[n - 1].odiNumber) }));
}

const buendel = bildeBuendel(bereit.beschwerden, ein.einordnungen, gruppen);
const hatBuendel = buendel.length > 0;

return [
  {
    json: {
      ok: true,
      runId: bereit.runId,
      callbackUrl: bereit.callbackUrl,
      buendel,
      hatBuendel,
      meldung: {
        runId: bereit.runId,
        // Ohne Bündel gibt es nichts freizugeben. Die resumeUrl hängt nur der Knoten "Melden: Wartet auf Freigabe" an.
        ereignisse: [{ schritt: 'buendelung', status: 'fertig' }, { schritt: 'freigabe', status: hatBuendel ? 'laeuft' : 'uebersprungen' }],
        daten: { buendel },
      },
    },
  },
];
