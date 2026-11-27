// Schritt 3b: Gruppierung der KI prüfen und Probleme bilden. Anzahlen und Unfälle zählt der Code aus den NHTSA-Feldern.
// Jede Beschwerde muss genau einer Gruppe zugeordnet sein, sonst Fehler. Gruppen mit gemischten Problemfeldern werden nach Problemfeld geteilt.
const bereit = $('Beschwerden bereit').first().json;
const ein = $('Einordnung vollständig').first().json;
const bedien = ein.einordnungen.filter((e) => e.bedienproblem);

let gruppen = [];
let beispielAntwort;
if (bedien.length > 0) {
  const g = geminiDaten($input.first().json);
  if (g.fehler) return fehlerErgebnis(bereit, 'buendelung', 'Gruppierung: ' + g.fehler);
  beispielAntwort = g.daten;
  // Gemini arbeitet mit der laufenden Nr. (1 bis n), nicht mit den langen NHTSA-Nummern. Die Zuordnung zurück macht dieser Code.
  const kurz = bedien.map((e, i) => ({ ...e, odiNumber: i + 1 }));
  const p = pruefeGruppen(kurz, g.daten);
  if (!p.ok) return fehlerErgebnis(bereit, 'buendelung', 'Die KI-Antwort zur Gruppierung entspricht nicht dem Schema: ' + p.fehler);
  gruppen = p.gruppen.map((gr) => ({ label: gr.label, odiNummern: gr.odiNummern.map((n) => bedien[n - 1].odiNumber) }));
}

const buendel = bildeBuendel(bereit.beschwerden, ein.einordnungen, gruppen);
const ausgeschlossen = bildeAusgeschlossene(bereit.beschwerden, ein.einordnungen);
const hatBuendel = buendel.length > 0;
const anfrage = bedien.length > 0 ? $('Gruppierung vorbereiten').first().json.anfrage : undefined;

return [
  {
    json: {
      ok: true,
      runId: bereit.runId,
      callbackUrl: bereit.callbackUrl,
      buendel,
      ausgeschlossen,
      hatBuendel,
      meldung: {
        runId: bereit.runId,
        // Ohne Probleme gibt es nichts zusammenzufassen und nichts freizugeben.
        ereignisse: hatBuendel
          ? [{ schritt: 'buendelung', status: 'fertig' }, { schritt: 'aufbereitung', status: 'laeuft' }]
          : [{ schritt: 'buendelung', status: 'fertig' }, { schritt: 'aufbereitung', status: 'uebersprungen' }, { schritt: 'freigabe', status: 'uebersprungen' }],
        daten: { buendel, ausgeschlossen },
        verlauf: [
          verlaufMitDetail(
            hatBuendel ? bedien.length + ' Beschwerden zu ' + buendel.length + ' Problemen zusammengefasst.' : 'Keine Beschwerde im Bereich Cockpit und HMI: Es gibt nichts zu gruppieren.',
            anfrage,
            beispielAntwort,
          ),
          ...(hatBuendel ? [{ text: 'Gemini schreibt die Zusammenfassungen mit Quellen und sucht mögliche Rückrufe.' }] : []),
        ],
      },
    },
  },
];
