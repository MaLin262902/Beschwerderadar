// Schritt 4c: Suchtreffer den Befunden zuordnen und den Referenzfall getrennt auswerten.
// Suchtreffer: mindestens zwei Suchbegriffe der KI kommen im Rückruf vor. Der Referenzfall wird nie als Treffer ausgegeben.
const eingabe = $('Eingabe prüfen').first().json;
const pruefung = $('Prüfung auswerten').first().json;
const inversion = $('Inversion auswerten').first().json;
const sammlung = $('Rückrufe sammeln').first().json;
const referenzAntwort = $input.first().json;

const MIN_BEGRIFFE = 2;

let referenzfall;
const referenzTreffer =
  referenzAntwort && !referenzAntwort.error && Array.isArray(referenzAntwort.results)
    ? referenzAntwort.results.find((r) => r && String(r.NHTSACampaignNumber || '').startsWith(REFERENZ.kampagne))
    : null;
if (referenzTreffer) {
  referenzfall = {
    status: 'abgerufen',
    rueckruf: mappeRueckruf(referenzTreffer),
    hinweis: 'Fest hinterlegter Fall aus ' + REFERENZ.beleg + ', über die Kampagnennummer ' + REFERENZ.kampagne + ' abgerufen. Kein Suchtreffer.',
  };
} else {
  referenzfall = { status: 'fehler', rueckruf: null, hinweis: 'Der Referenzfall ' + REFERENZ.kampagne + ' konnte bei der NHTSA nicht abgerufen werden.' };
}

const alleAbfragenFehlgeschlagen = sammlung.abfragen > 0 && sammlung.fehlgeschlagen === sammlung.abfragen;

const befunde = pruefung.verstoesse.map((id) => {
  const k = KATALOG.find((x) => x.id === id);
  const v = pruefung.vorgaben.find((x) => x.id === id);
  const s = inversion.szenarien.find((x) => x.vorgabeId === id);
  let beste = null;
  let besteZahl = 0;
  for (const r of sammlung.rueckrufe) {
    const zahl = s.suchbegriffe.filter((b) => r.suchtext.includes(b)).length;
    const mehr = zahl > besteZahl || (zahl === besteZahl && beste && (r.betroffeneFahrzeuge || 0) > (beste.betroffeneFahrzeuge || 0));
    if (zahl >= MIN_BEGRIFFE && (beste === null || mehr)) {
      beste = r;
      besteZahl = zahl;
    }
  }
  let rueckruf = null;
  if (beste) {
    const { suchtext, ...ohneSuchtext } = beste;
    rueckruf = ohneSuchtext;
  }
  return {
    id: 'b-' + id,
    vorgabeId: id,
    vorgabe: k.vorgabe,
    bewertung: v.bewertung,
    begruendung: v.begruendung,
    beleg: v.beleg,
    bereich: v.bereich,
    szenario: { titel: s.titel, ablauf: s.ablauf, folge: s.folge },
    schwere: s.schwere,
    wahrscheinlichkeit: s.wahrscheinlichkeit,
    suchbegriffe: s.suchbegriffe,
    rueckrufStatus: rueckruf ? 'treffer' : alleAbfragenFehlgeschlagen ? 'fehler' : 'keiner',
    rueckruf,
  };
});

return [
  {
    json: {
      ok: true,
      runId: eingabe.runId,
      callbackUrl: eingabe.callbackUrl,
      befunde,
      referenzfall,
      meldung: {
        runId: eingabe.runId,
        ereignisse: [{ schritt: 'rueckrufsuche', status: 'fertig' }, { schritt: 'bewertung', status: 'laeuft' }],
        daten: { referenzfall },
      },
    },
  },
];
