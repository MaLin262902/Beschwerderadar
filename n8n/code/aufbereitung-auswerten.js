// Schritt 4b: Zusammenfassungen und Rückruf-Vorschläge prüfen. Eine unbrauchbare Antwort bricht den Lauf nicht ab:
// Das Problem bleibt dann ohne Zusammenfassung, und das Dashboard sagt es. Rückrufe, die nicht in der NHTSA-Liste stehen, werden verworfen.
const b = $('Probleme bilden').first().json;
const rueckrufe = $('Rückrufe auswerten').first().json.rueckrufe.slice(0, RUECKRUFE_IM_PROMPT);
const vorbereitet = $('Aufbereitung vorbereiten').all();
const antworten = $input.all();
const teile = teileInPakete(b.buendel.map(aufbereitungsSicht), BUENDEL_CHUNK);

const ergebnisse = new Map();
let verworfen = 0;
let beispiel = null;
teile.forEach((block, i) => {
  const a = antworten[i];
  if (!a) return;
  const g = geminiDaten(a.json);
  if (g.fehler) return;
  if (!beispiel) beispiel = { anfrage: vorbereitet[i] && vorbereitet[i].json.anfrage, antwort: g.daten };
  const t = pruefeAufbereitungTeil(block, rueckrufe, g.daten);
  verworfen += t.verworfeneVorschlaege;
  for (const e of t.ergebnisse) ergebnisse.set(e.buendelId, e);
});

const buendel = b.buendel.map((x) => {
  const e = ergebnisse.get(x.id);
  return { ...x, zusammenfassung: e ? e.zusammenfassung : null, rueckrufe: e ? e.rueckrufe : [] };
});
const ohne = buendel.length - ergebnisse.size;
const mitRueckruf = buendel.filter((x) => x.rueckrufe.length > 0).length;
const verlauf = [
  verlaufMitDetail(
    ergebnisse.size + ' von ' + buendel.length + ' Problemen zusammengefasst, bei ' + mitRueckruf + ' passt möglicherweise ein Rückruf.',
    beispiel && beispiel.anfrage,
    beispiel && beispiel.antwort,
  ),
];
if (ohne > 0) verlauf.push({ text: ohne + ' Probleme ohne Zusammenfassung, weil die Antwort von Gemini fehlte oder nicht prüfbar war. Die Beschwerden selbst sind unverändert einsehbar.' });
if (verworfen > 0) verlauf.push({ text: verworfen + ' Rückruf-Vorschläge verworfen, weil sie nicht in der Liste der NHTSA standen.' });
verlauf.push({ text: 'Wartet auf die Freigabe durch den Nutzer.' });

return [
  {
    json: {
      ok: true,
      runId: b.runId,
      callbackUrl: b.callbackUrl,
      buendel,
      meldung: {
        runId: b.runId,
        ereignisse: [{ schritt: 'aufbereitung', status: 'fertig' }, { schritt: 'freigabe', status: 'laeuft' }],
        daten: { buendel },
        verlauf,
      },
    },
  },
];
