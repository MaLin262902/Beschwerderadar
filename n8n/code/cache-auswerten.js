// Schritt 1b: Die NHTSA war nicht erreichbar. Zwischenspeicher des letzten erfolgreichen Abrufs verwenden, falls vorhanden.
const vorher = $('Abruf auswerten').first().json;
const antwort = $input.first().json;

const gueltig =
  antwort && !antwort.error && typeof antwort.abgerufenAm === 'string' && Array.isArray(antwort.beschwerden) && antwort.beschwerden.length > 0 &&
  antwort.beschwerden.every((b) => b && typeof b.odiNumber === 'number' && typeof b.text === 'string' && typeof b.eingegangen === 'string');
if (!gueltig) {
  return fehlerErgebnis(vorher, 'abruf', 'Die NHTSA-Abfrage ist fehlgeschlagen (' + vorher.grund + '), und für dieses Fahrzeug gibt es noch keinen Zwischenspeicher.');
}

const gefiltert = filtereZeitraum(antwort.beschwerden, vorher.einstellungen.von, vorher.einstellungen.bis);
if (gefiltert.length === 0) {
  return fehlerErgebnis(vorher, 'abruf', 'Die NHTSA war nicht erreichbar, und im Zwischenspeicher gibt es im gewählten Zeitraum keine Beschwerden.');
}

return [
  {
    json: {
      ok: true,
      runId: vorher.runId,
      callbackUrl: vorher.callbackUrl,
      beschwerden: neuesteBeschwerden(filtereZeitraum(antwort.beschwerden, vorher.einstellungen.von, vorher.einstellungen.bis), vorher.einstellungen.anzahl),
      abgerufenAm: antwort.abgerufenAm,
    },
  },
];
