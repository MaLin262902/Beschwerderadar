// Gemeinsame Hilfsfunktionen. Der Generator (scripts/baue-workflow.mjs) stellt sie jedem Code-Knoten voran.

/** Fehler-Ergebnis, das über den Zweig „nein“ an den Knoten „Melden: Fehler“ geht. */
function fehlerErgebnis(eingabe, schritt, text) {
  return [
    {
      json: {
        ok: false,
        runId: eingabe.runId,
        callbackUrl: eingabe.callbackUrl,
        fehler: text,
        meldung: { runId: eingabe.runId, fehler: { schritt, meldung: text } },
      },
    },
  ];
}

/** Holt den JSON-Text aus einer Gemini-Antwort oder beschreibt, was schiefging. */
function geminiDaten(antwort) {
  if (antwort && antwort.error) {
    const e = antwort.error;
    let text = typeof e === 'string' ? e : e.description || e.message || JSON.stringify(e);
    // n8n verpackt die Antwort des Dienstes in Text; die eigentliche Meldung von Gemini steht in "message".
    const innen = /"message":\s*"([^"]+)"/.exec(text.replace(/\\"/g, '"'));
    if (innen) text = (e.httpCode ? 'HTTP ' + e.httpCode + ': ' : '') + innen[1];
    return { fehler: 'Gemini-Aufruf fehlgeschlagen (' + text + ')' };
  }
  const kandidat = antwort && antwort.candidates && antwort.candidates[0];
  const teile = kandidat && kandidat.content && kandidat.content.parts;
  const text = Array.isArray(teile) ? teile.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('') : '';
  if (!text) {
    const grund = kandidat && kandidat.finishReason ? ' (' + kandidat.finishReason + ')' : '';
    const block = antwort && antwort.promptFeedback && antwort.promptFeedback.blockReason ? ' Anfrage blockiert: ' + antwort.promptFeedback.blockReason + '.' : '';
    return { fehler: 'Gemini hat keine Antwort geliefert' + grund + '.' + block };
  }
  try {
    return { daten: JSON.parse(text) };
  } catch (e) {
    return { fehler: 'Die Antwort von Gemini ist kein gültiges JSON.' };
  }
}

const istText = (x) => typeof x === 'string' && x.trim().length > 0;
const istGanzzahl = (x, von, bis) => Number.isInteger(x) && x >= von && x <= bis;

/** NHTSA-Datensatz in die Form des Dashboards bringen. */
function mappeRueckruf(r, fahrzeug) {
  const kampagne = String(r.NHTSACampaignNumber || '');
  return {
    kampagne,
    hersteller: String(r.Manufacturer || r.Make || ''),
    fahrzeug: fahrzeug || [r.Make, r.Model, r.ModelYear].filter(Boolean).join(' '),
    komponente: String(r.Component || ''),
    zusammenfassung: String(r.Summary || ''),
    folge: String(r.Consequence || ''),
    betroffeneFahrzeuge: typeof r.PotentialNumberofUnitsAffected === 'number' ? r.PotentialNumberofUnitsAffected : null,
    datum: String(r.ReportReceivedDate || ''),
    url: 'https://www.nhtsa.gov/recalls?nhtsaId=' + kampagne.slice(0, 6),
  };
}
