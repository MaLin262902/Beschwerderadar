// Schritt 3: Bedienprobleme zu Bündeln zusammenfassen (gleiche Kategorie und gleiches Label). Anzahlen und Unfälle zählt der Code aus den NHTSA-Feldern.
const bereit = $('Beschwerden bereit').first().json;
const ein = $('Einordnung auswerten').first().json;

const buendel = bildeBuendel(bereit.beschwerden, ein.einordnungen);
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
