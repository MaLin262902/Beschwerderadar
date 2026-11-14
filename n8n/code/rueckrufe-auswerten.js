// Schritt 1d: Offizielle Rückrufe der NHTSA zum Fahrzeug auswerten. Ein Ausfall ist kein Abbruchgrund: Dann entfallen nur die Rückruf-Hinweise.
const bereit = $('Beschwerden bereit').first().json;
const antwort = $input.first().json;

let rueckrufe = [];
let status = 'ok';
if (!antwort || antwort.error || !Array.isArray(antwort.results)) {
  status = 'fehler';
} else {
  rueckrufe = normalisiereRueckrufe(antwort.results);
}

return [
  {
    json: {
      ok: true,
      runId: bereit.runId,
      callbackUrl: bereit.callbackUrl,
      rueckrufe,
      rueckrufeStatus: status,
      meldung: {
        runId: bereit.runId,
        daten: { rueckrufe, rueckrufeStatus: status },
        verlauf: [
          {
            text:
              status === 'ok'
                ? rueckrufe.length + ' offizielle Rückrufe zum Fahrzeug abgerufen.'
                : 'Die Rückrufe der NHTSA konnten nicht abgerufen werden. Die Hinweise auf mögliche Rückrufe entfallen in diesem Lauf.',
          },
          { text: 'Gemini ordnet die Beschwerden ein.' },
        ],
      },
    },
  },
];
