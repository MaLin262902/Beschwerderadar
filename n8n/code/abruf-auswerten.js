// Schritt 1: Antwort der NHTSA auswerten. Ist die Abfrage gescheitert, geht es zum Zwischenspeicher; ein leeres Ergebnis ist ein Fehler.
const eingabe = $('Eingabe prüfen').first().json;
const antwort = $input.first().json;

if (!antwort || antwort.error || !Array.isArray(antwort.results)) {
  const e = antwort && antwort.error;
  const grund = e ? (typeof e === 'string' ? e : e.description || e.message || 'unbekannter Fehler') : 'unerwartete Antwort';
  // Für unbekannte Fahrzeuge antwortet die NHTSA mit HTTP 400 und einer leeren Ergebnisliste: Das ist keine Störung.
  if (/results\\?"\s*:\s*\[\s*\]/.test(String(grund))) {
    return fehlerErgebnis(eingabe, 'abruf', 'Die NHTSA hat zu diesem Fahrzeug keine Beschwerden geliefert. Hersteller, Modell und Baujahr prüfen.');
  }
  return [{ json: { live: false, nachCache: true, runId: eingabe.runId, callbackUrl: eingabe.callbackUrl, cacheUrl: eingabe.cacheUrl, einstellungen: eingabe.einstellungen, grund: String(grund).slice(0, 160) } }];
}

// Der Zwischenspeicher bekommt so viele Beschwerden wie möglich, der Lauf nur die gewählte Menge.
const alle = neuesteBeschwerden(normalisiereBeschwerden(antwort.results), MAX_BESCHWERDEN);
if (alle.length === 0) {
  return fehlerErgebnis(eingabe, 'abruf', 'Die NHTSA hat zu diesem Fahrzeug keine Beschwerden geliefert. Hersteller, Modell und Baujahr prüfen.');
}
const { anzahl, von, bis } = eingabe.einstellungen;
const beschwerden = neuesteBeschwerden(filtereZeitraum(alle, von, bis), anzahl);
if (beschwerden.length === 0) {
  return fehlerErgebnis(eingabe, 'abruf', 'Im gewählten Zeitraum hat die NHTSA keine Beschwerden (zum Fahrzeug insgesamt ' + alle.length + '). Zeitraum in den Einstellungen ändern.');
}

const abgerufenAm = new Date().toISOString();
return [
  {
    json: {
      live: true,
      runId: eingabe.runId,
      callbackUrl: eingabe.callbackUrl,
      cacheUrl: eingabe.cacheUrl,
      beschwerden,
      abgerufenAm,
      cacheBody: { abgerufenAm, fahrzeug: eingabe.fahrzeug, beschwerden: alle },
    },
  },
];
