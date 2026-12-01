import { describe, expect, it } from 'vitest';
import { istBuendel, laufBeendet, neuerLauf, pruefeMeldung, wendeMeldungAn } from './lauf';
import {
  ANZAHL_STANDARD,
  AUSSERHALB,
  MAX_PROBLEMFELDER,
  NEUES_FELD,
  SONSTIGES_KI,
  STANDARD_PROBLEMFELDER,
  aufbereitungsSicht,
  begrenzeNeueFelder,
  bildeAusgeschlossene,
  bildeBuendel,
  datumIso,
  filtereZeitraum,
  monateZurueck,
  zeitraumUebersicht,
  entscheide,
  erstelleProtokoll,
  fahrzeugSchluessel,
  istFahrzeugErlaubt,
  kategorieAuswahl,
  labelSchluessel,
  neuesteBeschwerden,
  normalisiereBeschwerden,
  normalisiereRueckrufe,
  pruefeAufbereitungTeil,
  pruefeEinordnungen,
  pruefeEinordnungenTeil,
  pruefeEinstellungen,
  pruefeEntscheidungen,
  pruefeGruppen,
  pruefeProblemfelder,
  pruefeZuordnungen,
  rueckrufUrl,
  pauseSekunden,
  schaetzeAufwand,
  teileInPakete,
  wendeFreigabeAn,
} from './radar';
import type { Ausgeschlossen, Beschwerde, Einordnung, Rueckruf } from './typen';

const F = STANDARD_PROBLEMFELDER;

const roh = (odi: number, datum: string, extra: Record<string, unknown> = {}) => ({
  odiNumber: odi,
  dateComplaintFiled: datum,
  dateOfIncident: datum,
  summary: `Text ${odi}`,
  components: 'ELECTRICAL SYSTEM',
  crash: false,
  fire: false,
  numberOfInjuries: 0,
  numberOfDeaths: 0,
  ...extra,
});

const beschwerde = (odi: number, extra: Partial<Beschwerde> = {}): Beschwerde => ({
  odiNumber: odi, eingegangen: '2026-01-01', vorfall: null, text: `Original ${odi}`, komponenten: '', unfall: false, feuer: false, verletzte: 0, tote: 0, ...extra,
});
const einordnung = (odi: number, label: string, kategorie = F[2], bedienproblem = true, extra: Partial<Einordnung> = {}): Einordnung => ({
  odiNumber: odi, bedienproblem, kategorie: bedienproblem ? kategorie : AUSSERHALB, label, kurzfassung: `Kurz ${odi}`, begruendung: 'Weil.', ...extra,
});
const rueckruf = (kampagne: string, extra: Partial<Rueckruf> = {}): Rueckruf => ({
  kampagne, datum: '2023-02-01', komponente: 'ELECTRICAL SYSTEM', zusammenfassung: 'Display fällt aus.', folge: '', betroffeneFahrzeuge: null, url: rueckrufUrl(kampagne), ...extra,
});

describe('Beschwerden aus der NHTSA', () => {
  it('liest das Datum der NHTSA und verwirft unbrauchbare Datensätze', () => {
    expect(datumIso('11/04/2026')).toBe('2026-11-04');
    expect(datumIso('2026-11-04')).toBeNull();
    const liste = normalisiereBeschwerden([roh(1, '11/04/2026'), roh(2, 'kaputt'), { odiNumber: 3, dateComplaintFiled: '11/04/2026', summary: '' }, roh(4, '10/01/2026', { crash: true, numberOfInjuries: 2 })]);
    expect(liste.map((b) => b.odiNumber)).toEqual([1, 4]);
    expect(liste[1]).toMatchObject({ unfall: true, verletzte: 2 });
  });

  it('nimmt die neuesten nach Datum, nicht nach Textreihenfolge', () => {
    const liste = normalisiereBeschwerden([roh(1, '02/22/2025'), roh(2, '11/04/2026'), roh(3, '09/28/2026'), roh(4, '11/04/2026')]);
    expect(neuesteBeschwerden(liste, 3).map((b) => b.odiNumber)).toEqual([4, 2, 3]);
  });

  it('teilt in Pakete und bildet Fahrzeugschlüssel; nur Fahrzeuge der Auswahl sind erlaubt', () => {
    expect(teileInPakete([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(fahrzeugSchluessel({ make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 })).toBe('ford-mustang-mach-e-2022');
    expect(istFahrzeugErlaubt({ make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 })).toBe(true);
    expect(istFahrzeugErlaubt({ make: 'Ford', model: 'Mustang Mach-E', modelYear: 2021 })).toBe(false);
  });
});

describe('Zeitraum', () => {
  const liste = [beschwerde(1, { eingegangen: '2026-01-05' }), beschwerde(2, { eingegangen: '2026-06-15' }), beschwerde(3, { eingegangen: '2026-10-30' })];

  it('filtert mit einschließlichen Grenzen, beide optional', () => {
    expect(filtereZeitraum(liste).map((b) => b.odiNumber)).toEqual([1, 2, 3]);
    expect(filtereZeitraum(liste, '2026-06-15').map((b) => b.odiNumber)).toEqual([2, 3]);
    expect(filtereZeitraum(liste, undefined, '2026-06-15').map((b) => b.odiNumber)).toEqual([1, 2]);
    expect(filtereZeitraum(liste, '2026-06-16', '2026-10-29')).toEqual([]);
  });

  it('rechnet Monate zurück und zählt je Zeitraum für die Einstellungen', () => {
    expect(monateZurueck(new Date(2026, 10, 14), 6)).toBe('2026-05-14');
    expect(monateZurueck(new Date(2026, 1, 28), 3)).toBe('2025-11-28');
    const u = zeitraumUebersicht(liste, new Date(2026, 10, 14));
    expect(u).toMatchObject({ gesamt: 3, aeltestes: '2026-01-05', neuestes: '2026-10-30', tage: ['2026-01-05', '2026-06-15', '2026-10-30'] });
    expect(u.letzte).toEqual([{ monate: 3, anzahl: 1 }, { monate: 6, anzahl: 2 }, { monate: 12, anzahl: 3 }, { monate: 24, anzahl: 3 }]);
  });

  it('prüft den Zeitraum in den Einstellungen', () => {
    expect(pruefeEinstellungen({ von: '2026-01-01', bis: '2026-02-01' })).toMatchObject({ ok: true, einstellungen: { von: '2026-01-01', bis: '2026-02-01' } });
    expect(pruefeEinstellungen({ von: '2026-02-01', bis: '2026-01-01' }).ok).toBe(false);
    expect(pruefeEinstellungen({ von: '01.01.2026' }).ok).toBe(false);
    expect(pruefeEinstellungen({ von: '2026-13-45' }).ok).toBe(false);
    expect(pruefeEinstellungen({})).toMatchObject({ ok: true });
    expect('von' in (pruefeEinstellungen({}) as { einstellungen: object }).einstellungen).toBe(false);
  });
});

describe('Rückrufe der NHTSA', () => {
  it('liest Rückrufe, neueste zuerst, und baut den Link zum offiziellen Portal', () => {
    const liste = normalisiereRueckrufe([
      { NHTSACampaignNumber: '21V834000', ReportReceivedDate: '25/10/2021', Component: 'AIR BAGS', Summary: 'Airbag.', Consequence: 'Gefahr.' },
      { NHTSACampaignNumber: '22V844000', ReportReceivedDate: '15/11/2022', Component: 'LIGHTS', Summary: 'Rücklicht.' },
      { NHTSACampaignNumber: '', Summary: 'ohne Nummer' },
    ]);
    expect(liste.map((r) => [r.kampagne, r.datum])).toEqual([['22V844000', '2022-11-15'], ['21V834000', '2021-10-25']]);
    expect(liste[0].url).toBe('https://www.nhtsa.gov/recalls?nhtsaId=22V844');
    expect(normalisiereRueckrufe('kaputt')).toEqual([]);
  });
});

describe('Einstellungen und Problemfelder', () => {
  it('nimmt Standardwerte, wenn nichts angegeben ist', () => {
    const r = pruefeEinstellungen(undefined);
    expect(r.ok && r.einstellungen).toEqual({ anzahl: ANZAHL_STANDARD, problemfelder: F });
  });

  it.each([
    ['zu wenig', { anzahl: 5 }],
    ['zu viel', { anzahl: 1001 }],
    ['keine ganze Zahl', { anzahl: 50.5 }],
    ['Text statt Zahl', { anzahl: '50' }],
    ['elf Problemfelder', { problemfelder: Array.from({ length: 11 }, (_, i) => `Problemfeld Nummer ${i}`) }],
    ['doppeltes Problemfeld', { problemfelder: ['Anzeige fällt aus', 'anzeige fällt aus!'] }],
    ['reservierter Name', { problemfelder: [AUSSERHALB] }],
    ['zu kurzer Name', { problemfelder: ['ab'] }],
    ['keine Problemfelder', { problemfelder: [] }],
  ])('lehnt ab: %s', (_n, e) => {
    expect(pruefeEinstellungen(e).ok).toBe(false);
  });

  it('akzeptiert bis zu zehn eigene Problemfelder und die Obergrenze von 1000', () => {
    const felder = Array.from({ length: MAX_PROBLEMFELDER }, (_, i) => `Problemfeld Nummer ${i}`);
    expect(pruefeProblemfelder(felder).ok).toBe(true);
    expect(pruefeEinstellungen({ anzahl: 1000, problemfelder: felder }).ok).toBe(true);
  });

  it('schätzt den Aufwand für die Warnung vor dem Start', () => {
    expect(schaetzeAufwand(50).aufrufe).toBeLessThan(schaetzeAufwand(1000).aufrufe);
    expect(schaetzeAufwand(1000).pakete).toBe(100);
    // 50 Beschwerden brauchten im echten Lauf 13 Aufrufe: Die Schätzung liegt nah dran und pausiert dabei noch nicht
    expect(schaetzeAufwand(50).aufrufe).toBeGreaterThanOrEqual(10);
    expect(schaetzeAufwand(50).aufrufe).toBeLessThanOrEqual(13);
    expect(pauseSekunden(schaetzeAufwand(50).aufrufe)).toBe(0);
    expect(pauseSekunden(schaetzeAufwand(100).aufrufe)).toBeGreaterThan(0);
  });
});

describe('pruefeEinordnungen', () => {
  const paket = [beschwerde(1), beschwerde(2)];
  const gut = (nr: number, extra: object = {}) => ({ nr, bedienproblem: true, kategorie: F[0], neuesFeld: '', label: 'Anzeige fällt aus', kurzfassung: 'k', begruendung: 'b', ...extra });

  it('nimmt eine vollständige, widerspruchsfreie Antwort an', () => {
    const r = pruefeEinordnungen(paket, { einordnungen: [gut(1), gut(2, { bedienproblem: false, kategorie: AUSSERHALB })] });
    expect(r.ok).toBe(true);
  });

  it.each([
    ['fehlende Beschwerde', { einordnungen: [gut(1)] }],
    ['doppelte Beschwerde', { einordnungen: [gut(1), gut(1), gut(2)] }],
    ['unbekanntes Problemfeld', { einordnungen: [gut(1), gut(2, { kategorie: 'Etwas anderes' })] }],
    ['Widerspruch Bedienproblem und Problemfeld', { einordnungen: [gut(1), gut(2, { bedienproblem: false })] }],
    ['Vorschlag ohne Namen', { einordnungen: [gut(1), gut(2, { kategorie: NEUES_FELD, neuesFeld: '' })] }],
    ['leeres Label', { einordnungen: [gut(1), gut(2, { label: ' ' })] }],
    ['zusätzliche Beschwerde', { einordnungen: [gut(1), gut(2), gut(3)] }],
    ['keine Liste', { daten: [] }],
  ])('lehnt ab: %s', (_name, antwort) => {
    expect(pruefeEinordnungen(paket, antwort).ok).toBe(false);
  });

  it('übernimmt Vorschläge der KI für neue Problemfelder und markiert sie', () => {
    const r = pruefeEinordnungen(paket, { einordnungen: [gut(1, { kategorie: NEUES_FELD, neuesFeld: 'Rückfahrkamera' }), gut(2, { kategorie: NEUES_FELD, neuesFeld: STANDARD_PROBLEMFELDER[0].toUpperCase() })] });
    expect(r.ok && r.einordnungen[0]).toMatchObject({ kategorie: 'Rückfahrkamera', vonKi: true });
    // Ein Vorschlag, der einem eigenen Problemfeld entspricht, gilt als dieses Feld
    expect(r.ok && r.einordnungen[1]).toMatchObject({ kategorie: F[0] });
    expect(r.ok && r.einordnungen[1].vonKi).toBeUndefined();
  });

  it('bietet den Vorschlag nur an, solange weniger als zehn Problemfelder bestehen', () => {
    expect(kategorieAuswahl(F)).toContain(NEUES_FELD);
    const zehn = Array.from({ length: MAX_PROBLEMFELDER }, (_, i) => `Problemfeld Nummer ${i}`);
    expect(kategorieAuswahl(zehn)).not.toContain(NEUES_FELD);
    expect(pruefeEinordnungen([beschwerde(1)], { einordnungen: [gut(1, { kategorie: NEUES_FELD, neuesFeld: 'Etwas Neues' })] }, zehn).ok).toBe(false);
  });

  it('prüft gegen die eigenen Problemfelder des Laufs', () => {
    expect(pruefeEinordnungen([beschwerde(1)], { einordnungen: [gut(1, { kategorie: 'Eigenes Feld' })] }, ['Eigenes Feld']).ok).toBe(true);
    expect(pruefeEinordnungen([beschwerde(1)], { einordnungen: [gut(1)] }, ['Eigenes Feld']).ok).toBe(false);
  });
});

describe('Vorschläge der KI begrenzen', () => {
  const vorschlag = (odi: number, name: string) => einordnung(odi, 'x', name, true, { vonKi: true });

  it('vereinheitlicht Schreibvarianten und hält höchstens zehn Problemfelder ein', () => {
    const felder = Array.from({ length: 8 }, (_, i) => `Problemfeld Nummer ${i}`);
    const ein = [vorschlag(1, 'Kamera'), vorschlag(2, 'kamera.'), vorschlag(3, 'Kamera'), vorschlag(4, 'Navigation'), vorschlag(5, 'Navigation'), vorschlag(6, 'Hupe'), einordnung(7, 'y', felder[0])];
    const r = begrenzeNeueFelder(ein, felder);
    // Platz für zwei: Kamera (3x) bleibt, das zweite Feld ist das Sammelfeld für Navigation und Hupe
    expect(r.map((e) => e.kategorie)).toEqual(['Kamera', 'Kamera', 'Kamera', SONSTIGES_KI, SONSTIGES_KI, SONSTIGES_KI, felder[0]]);
    expect(new Set(r.map((e) => e.kategorie)).size + felder.length - 1).toBeLessThanOrEqual(MAX_PROBLEMFELDER);
  });

  it('lässt alle Vorschläge, wenn genug Platz ist', () => {
    const r = begrenzeNeueFelder([vorschlag(1, 'Kamera'), vorschlag(2, 'Navigation')], F);
    expect(r.map((e) => e.kategorie)).toEqual(['Kamera', 'Navigation']);
  });
});

describe('Teilweise Einordnung und Gruppierung', () => {
  const paket = [beschwerde(1), beschwerde(2), beschwerde(3)];
  const gut = (nr: number) => ({ nr, bedienproblem: true, kategorie: F[0], neuesFeld: '', label: 'Anzeige fällt aus', kurzfassung: 'k', begruendung: 'b' });

  it('meldet ausgelassene Beschwerden getrennt von echten Fehlern', () => {
    const r = pruefeEinordnungenTeil(paket, { einordnungen: [gut(1), gut(3)] });
    expect(r).toMatchObject({ fehler: null, fehlend: [2] });
    expect(r.einordnungen.map((e) => e.odiNumber)).toEqual([1, 3]);
    expect(pruefeEinordnungenTeil(paket, { einordnungen: [gut(1), gut(1), gut(2), gut(3)] }).fehler).toContain('mehrfach');
    expect(pruefeEinordnungenTeil(paket, { einordnungen: [gut(1), gut(2), gut(3), gut(9)] }).fehler).toContain('außerhalb von 1 bis 3');
    expect(pruefeEinordnungen(paket, { einordnungen: [gut(1), gut(3)] }).ok).toBe(false);
  });

  const ein = [einordnung(1, 'Warnung A', F[1]), einordnung(2, 'Warnung B', F[1]), einordnung(3, 'Kamera ohne Bild', F[0])];

  it('prüft die Gruppierung streng: jede Beschwerde genau einmal, nichts Unbekanntes', () => {
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'Warnungen', odiNummern: [1, 2] }, { label: 'Kamera', odiNummern: [3] }] }).ok).toBe(true);
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'Warnungen', odiNummern: [1, 2] }] }).ok).toBe(false);
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'W', odiNummern: [1, 2] }, { label: 'K', odiNummern: [2, 3] }] }).ok).toBe(false);
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'W', odiNummern: [1, 2, 3, 99] }] }).ok).toBe(false);
    expect(pruefeGruppen(ein, { gruppen: [{ label: ' ', odiNummern: [1, 2, 3] }] }).ok).toBe(false);
  });

  it('bildet Probleme aus Gruppen und teilt eine Gruppe mit gemischten Problemfeldern nach Problemfeld', () => {
    const beschwerden = [beschwerde(1, { unfall: true }), beschwerde(2), beschwerde(3)];
    const gut = bildeBuendel(beschwerden, ein, [{ label: 'Warnung bei Ausfall unklar', odiNummern: [1, 2] }, { label: 'Kamera ohne Bild', odiNummern: [3] }]);
    expect(gut.map((b) => [b.label, b.anzahl, b.mitUnfall])).toEqual([['Warnung bei Ausfall unklar', 2, 1], ['Kamera ohne Bild', 1, 0]]);
    const gemischt = bildeBuendel(beschwerden, ein, [{ label: 'Alles', odiNummern: [1, 2, 3] }]);
    expect(gemischt.map((b) => [b.kategorie, b.anzahl])).toEqual([[F[1], 2], [F[0], 1]]);
  });
});

describe('Probleme', () => {
  const beschwerden = [
    beschwerde(1, { unfall: true }), beschwerde(2), beschwerde(3, { verletzte: 1 }), beschwerde(4), beschwerde(5), beschwerde(6),
  ];
  const einordnungen = [
    einordnung(1, 'Touchscreen reagiert nicht', F[2]),
    einordnung(2, 'Touchscreen reagiert nicht.', F[2]), // gleiches Label bis auf Satzzeichen
    einordnung(3, 'Touchscreen reagiert nicht', F[2]),
    einordnung(4, 'Kamera ohne Bild', F[0]),
    einordnung(5, 'Türschloss defekt', '', false),
    einordnung(6, 'Touchscreen reagiert nicht', F[5]), // gleiches Label, anderes Problemfeld: eigenes Problem mit (1) und (2)
  ];

  it('fasst nach Problemfeld und Label zusammen, nummeriert doppelte Namen und zählt Unfälle aus den NHTSA-Feldern', () => {
    const b = bildeBuendel(beschwerden, einordnungen);
    expect(b.map((x) => [x.label, x.anzahl, x.mitUnfall])).toEqual([
      ['Touchscreen reagiert nicht (1)', 3, 2],
      ['Kamera ohne Bild', 1, 0],
      ['Touchscreen reagiert nicht (2)', 1, 0],
    ]);
    expect(b[0].beschwerden[0].original).toBe('Original 1');
    expect(b.every(istBuendel)).toBe(true);
    expect(labelSchluessel('Touchscreen reagiert nicht.')).toBe(labelSchluessel('touchscreen  reagiert NICHT'));
  });

  it('Beschwerden außerhalb des Bereichs kommen in kein Problem, bleiben aber als Ausgeschlossene sichtbar', () => {
    expect(bildeBuendel(beschwerden, einordnungen).flatMap((b) => b.beschwerden.map((x) => x.odiNumber))).not.toContain(5);
    const a = bildeAusgeschlossene(beschwerden, einordnungen);
    expect(a.map((x) => x.odiNumber)).toEqual([5]);
    expect(a[0]).toMatchObject({ label: 'Türschloss defekt', original: 'Original 5' });
  });

  const buendel = bildeBuendel(beschwerden, einordnungen);

  it('verlangt eine eindeutige Entscheidung je Problem und prüft Problemfelder', () => {
    expect(pruefeEntscheidungen(buendel, [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt' }], F).ok).toBe(false);
    const alle = buendel.map((b) => ({ buendelId: b.id, entscheidung: 'bestaetigt' }));
    expect(pruefeEntscheidungen(buendel, alle, F).ok).toBe(true);
    expect(pruefeEntscheidungen(buendel, [...alle, { buendelId: 'buendel-1', entscheidung: 'verworfen' }], F).ok).toBe(false);
    expect(pruefeEntscheidungen(buendel, alle.map((e) => ({ ...e, kategorie: 'x' })), F).ok).toBe(false); // zu kurz
    expect(pruefeEntscheidungen(buendel, alle.map((e) => ({ ...e, kategorie: AUSSERHALB })), F).ok).toBe(false);
  });

  it('erlaubt bei der Freigabe auch Problemfelder, die die KI vorgeschlagen hat', () => {
    const mitVorschlag = bildeBuendel([beschwerde(1)], [einordnung(1, 'Hupe still', 'Hupe', true, { vonKi: true })]);
    expect(mitVorschlag[0].vonKi).toBe(true);
    expect(pruefeEntscheidungen(mitVorschlag, [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt', kategorie: 'Hupe' }], F).ok).toBe(true);
  });

  it('übernimmt ein bei der Freigabe neu angelegtes Problemfeld und führt andere Schreibweisen zusammen', () => {
    const p = pruefeEntscheidungen(buendel, [
      { buendelId: 'buendel-1', entscheidung: 'bestaetigt', kategorie: '  Klima   und Heizung ' },
      { buendelId: 'buendel-2', entscheidung: 'bestaetigt', kategorie: 'klima und heizung' },
      { buendelId: 'buendel-3', entscheidung: 'bestaetigt', kategorie: F[0].toUpperCase() },
    ], F);
    if (!p.ok) throw new Error(p.fehler);
    expect(p.entscheidungen.map((e) => e.kategorie)).toEqual(['Klima und Heizung', 'Klima und Heizung', F[0]]);
    expect(entscheide(buendel, p.entscheidungen, '2026-12-01T10:00:00.000Z')[0]).toMatchObject({ kategorie: 'Klima und Heizung', kategorieGeaendert: true });
    const z = pruefeZuordnungen(buendel, bildeAusgeschlossene(beschwerden, einordnungen), p.entscheidungen, F, [
      { odiNumber: 5, ziel: { neu: { label: 'Neues Problem', kategorie: 'Klima und Heizung' } } },
    ]);
    expect(z.ok).toBe(true);
  });

  it('protokolliert Korrekturen und nimmt nur bestätigte Probleme in den Bericht', () => {
    const p = pruefeEntscheidungen(buendel, [
      { buendelId: 'buendel-1', entscheidung: 'bestaetigt', kategorie: F[4] },
      { buendelId: 'buendel-2', entscheidung: 'verworfen', kategorie: F[1] },
      { buendelId: 'buendel-3', entscheidung: 'bestaetigt' },
    ], F);
    if (!p.ok) throw new Error(p.fehler);
    const e = entscheide(buendel, p.entscheidungen, '2026-11-10T10:00:00.000Z');
    expect(e[0]).toMatchObject({ kategorie: F[4], urspruenglicheKategorie: F[2], kategorieGeaendert: true });
    // Ein verworfenes Problem behält das Problemfeld der KI: Eine Änderung gilt nur für bestätigte.
    expect(e[1]).toMatchObject({ entscheidung: 'verworfen', kategorieGeaendert: false });
    const protokoll = erstelleProtokoll({
      runId: 'lauf-test', modell: 'm', fahrzeug: { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 },
      quelle: { art: 'cache', abgerufenAm: '2026-11-01T08:00:00.000Z' }, einstellungen: { anzahl: 50, problemfelder: F }, einordnungen, buendel: e,
      ausgeschlossen: bildeAusgeschlossene(beschwerden, einordnungen), zuordnungen: [], rueckrufe: [], jetzt: '2026-11-10T10:00:00.000Z',
    });
    expect(protokoll.zusammenfassung).toMatchObject({ beschwerden: 6, imBereich: 5, ausserhalb: 1, buendel: 3, bestaetigt: 2, verworfen: 1, kategorieGeaendert: 1, zugeordnet: 0 });
    expect(protokoll.bericht).toContain('Zwischengespeicherte Daten vom');
    expect(protokoll.bericht).toContain('Touchscreen reagiert nicht');
    expect(protokoll.bericht).not.toContain('Kamera ohne Bild'); // verworfen
    expect(protokoll.bericht).toContain('vom Nutzer geändert');
    expect(protokoll.bericht).toContain('Cockpit- und HMI-Design');
    expect(protokoll.bericht).toContain('alt="Honberg Motors AG"');
    expect(protokoll.bericht).toContain('src="data:image/png;base64,');
    expect(protokoll.bericht).toContain('Problemfeld');
    expect(protokoll.bericht).not.toContain('Kategorie');
    expect(protokoll.bericht).toContain('Türschloss defekt'); // außerhalb unseres Bereichs
    expect(protokoll.bericht.startsWith('<!doctype html>')).toBe(true);
  });
});

describe('Zuordnung ausgeschlossener Beschwerden', () => {
  const beschwerden = [beschwerde(1), beschwerde(2), beschwerde(3, { unfall: true })];
  const einordnungen = [
    einordnung(1, 'Touchscreen reagiert nicht', F[2]),
    einordnung(2, 'Türschloss defekt', '', false),
    einordnung(3, 'Rückspiegel lässt sich nicht verstellen', '', false),
  ];
  const buendel = bildeBuendel(beschwerden, einordnungen);
  const ausgeschlossen = bildeAusgeschlossene(beschwerden, einordnungen);
  const entscheidungen = [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt' as const }];

  it('prüft Ziele: nur bekannte Beschwerden, nur bestätigte Probleme, neues Problem mit Namen und gültigem Problemfeld', () => {
    const ok = pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, [
      { odiNumber: 2, ziel: { buendelId: 'buendel-1' } },
      { odiNumber: 3, ziel: { neu: { label: 'Rückspiegel-Steuerung', kategorie: F[2] } } },
    ]);
    expect(ok.ok).toBe(true);
    expect(pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, undefined)).toMatchObject({ ok: true, zuordnungen: [] });
    expect(pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, [{ odiNumber: 1, ziel: { buendelId: 'buendel-1' } }]).ok).toBe(false); // nicht ausgeschlossen
    expect(pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, [{ odiNumber: 2, ziel: { buendelId: 'buendel-9' } }]).ok).toBe(false);
    expect(pruefeZuordnungen(buendel, ausgeschlossen, [{ buendelId: 'buendel-1', entscheidung: 'verworfen' }], F, [{ odiNumber: 2, ziel: { buendelId: 'buendel-1' } }]).ok).toBe(false);
    expect(pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, [{ odiNumber: 2, ziel: { neu: { label: 'x', kategorie: F[2] } } }]).ok).toBe(false);
    expect(pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, [{ odiNumber: 2, ziel: { neu: { label: 'Neues Problem', kategorie: AUSSERHALB } } }]).ok).toBe(false);
    expect(pruefeZuordnungen(buendel, ausgeschlossen, entscheidungen, F, [{ odiNumber: 2, ziel: { buendelId: 'buendel-1' } }, { odiNumber: 2, ziel: { buendelId: 'buendel-1' } }]).ok).toBe(false);
  });

  it('zugeordnete Beschwerden zählen im Problem und im Bericht, neue Probleme gelten als vom Nutzer bestätigt', () => {
    const zuordnungen = [
      { odiNumber: 2, ziel: { buendelId: 'buendel-1' } },
      { odiNumber: 3, ziel: { neu: { label: 'Rückspiegel-Steuerung', kategorie: F[2] } } },
    ];
    const r = wendeFreigabeAn(buendel, ausgeschlossen, entscheidungen, zuordnungen, '2026-11-10T10:00:00.000Z');
    expect(r.ausgeschlossen).toEqual([]);
    expect(r.buendel[0]).toMatchObject({ anzahl: 2, manuellHinzu: [2] });
    expect(r.buendel[1]).toMatchObject({ id: 'manuell-1', manuell: true, anzahl: 1, mitUnfall: 1, entscheidung: 'bestaetigt', label: 'Rückspiegel-Steuerung' });
    const protokoll = erstelleProtokoll({
      runId: 'r', modell: 'm', fahrzeug: { make: 'Ford', model: 'X', modelYear: 2022 }, quelle: { art: 'live', abgerufenAm: '2026-11-10T09:00:00.000Z' },
      einstellungen: { anzahl: 50, problemfelder: F }, einordnungen, buendel: r.buendel, ausgeschlossen: r.ausgeschlossen, zuordnungen: zuordnungen as never, rueckrufe: [], jetzt: '2026-11-10T10:00:00.000Z',
    });
    expect(protokoll.zusammenfassung).toMatchObject({ zugeordnet: 2, bestaetigt: 2, buendel: 1 });
    expect(protokoll.bericht).toContain('vom Nutzer zugeordnet');
    expect(protokoll.bericht).toContain('vom Nutzer angelegt');
  });
});

describe('Aufbereitung: Zusammenfassung mit Quellen und Rückrufe', () => {
  const beschwerden = [beschwerde(1001), beschwerde(1002), beschwerde(1003)];
  const buendel = bildeBuendel(beschwerden, beschwerden.map((b) => einordnung(b.odiNumber, 'Display schwarz', F[0])));
  const rueck = [rueckruf('22V111000'), rueckruf('22V222000')];
  const satz = (text: string, quellen: number[]) => ({ text, quellen });
  const gute = (extra: object = {}) => ({ nr: 1, saetze: [satz('Das Display fällt aus.', [1, 2]), satz('Es bleibt schwarz.', [3]), satz('Neustart hilft nicht.', [2])], rueckrufe: [], ...extra });

  it('übersetzt die laufenden Nummern der Quellen in NHTSA-Nummern', () => {
    const r = pruefeAufbereitungTeil(buendel, rueck, { buendel: [gute()] });
    expect(r.fehler).toBeNull();
    expect(r.ergebnisse[0].zusammenfassung.map((s) => s.quellen)).toEqual([[1001, 1002], [1003], [1002]]);
  });

  it.each([
    ['Quelle außerhalb des Problems', gute({ saetze: [satz('a', [9]), satz('b', [1]), satz('c', [2])] })],
    ['Satz ohne Quelle', gute({ saetze: [satz('a', []), satz('b', [1]), satz('c', [2])] })],
    ['zu wenige Sätze', gute({ saetze: [satz('a', [1])] })],
    ['zu viele Sätze', gute({ saetze: [1, 2, 3, 1, 2].map((q) => satz('a', [q])) })],
    ['leerer Satz', gute({ saetze: [satz(' ', [1]), satz('b', [1]), satz('c', [2])] })],
    ['Quelle ist keine ganze Zahl', gute({ saetze: [satz('a', [1.5]), satz('b', [1]), satz('c', [2])] })],
  ])('weist ab: %s', (_n, eintrag) => {
    const r = pruefeAufbereitungTeil(buendel, rueck, { buendel: [eintrag] });
    expect(r.ergebnisse).toHaveLength(0);
    expect(r.fehler).not.toBeNull();
  });

  it('meldet fehlende Probleme getrennt und verlangt bei kleinen Problemen weniger Sätze', () => {
    expect(pruefeAufbereitungTeil(buendel, rueck, { buendel: [] }).fehlend).toEqual([buendel[0].id]);
    const klein = bildeBuendel([beschwerde(1)], [einordnung(1, 'x', F[0])]);
    expect(pruefeAufbereitungTeil(klein, rueck, { buendel: [gute({ saetze: [satz('Nur eine Beschwerde.', [1])] })] }).ergebnisse).toHaveLength(1);
  });

  it('übernimmt nur Rückrufe aus der abgerufenen Liste und verwirft erfundene', () => {
    const r = pruefeAufbereitungTeil(buendel, rueck, { buendel: [gute({ rueckrufe: [{ nr: 2, grund: 'Gleiche Komponente.' }, { nr: 7, grund: 'Erfunden.' }, { nr: 2, grund: 'doppelt' }, { nr: 1, grund: ' ' }] })] });
    expect(r.ergebnisse[0].rueckrufe).toEqual([{ kampagne: '22V222000', grund: 'Gleiche Komponente.' }]);
    expect(r.verworfeneVorschlaege).toBe(3);
  });

  it('begrenzt sehr große Probleme auf die neuesten Beschwerden, auf die sich auch die Quellen beziehen', () => {
    const viele = bildeBuendel(Array.from({ length: 100 }, (_, i) => beschwerde(i + 1)), Array.from({ length: 100 }, (_, i) => einordnung(i + 1, 'Display schwarz', F[0])));
    expect(viele[0].beschwerden).toHaveLength(100);
    expect(aufbereitungsSicht(viele[0]).beschwerden).toHaveLength(60);
  });
});

describe('Bericht', () => {
  it('maskiert fremde Texte, damit kein HTML aus Beschwerden oder KI-Antworten im Bericht landet', () => {
    const b = bildeBuendel([beschwerde(1)], [{ ...einordnung(1, '<script>alert(1)</script> & "x"') }]);
    b[0].zusammenfassung = [{ text: '<img src=x onerror=alert(2)>', quellen: [1] }];
    b[0].rueckrufe = [{ kampagne: '22V111000', grund: '<b>fett</b>' }];
    const e = entscheide(b, [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt' }], '2026-11-10T10:00:00.000Z');
    const html = erstelleProtokollFuerTest(e);
    expect(html).not.toContain('<script>');
    expect(html.match(/<img/g)).toHaveLength(1); // nur das Logo
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>fett');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;');
    expect(html).toContain('NHTSA 1');
    expect(html).toContain('https://www.nhtsa.gov/recalls?nhtsaId=22V111');
  });

  function erstelleProtokollFuerTest(e: ReturnType<typeof entscheide>) {
    return erstelleProtokoll({
      runId: 'r', modell: 'm', fahrzeug: { make: 'Ford', model: 'X', modelYear: 2022 }, quelle: { art: 'live', abgerufenAm: '2026-11-10T09:00:00.000Z' },
      einstellungen: { anzahl: 50, problemfelder: F }, einordnungen: [einordnung(1, 'x')], buendel: e, ausgeschlossen: [] as Ausgeschlossen[], zuordnungen: [], rueckrufe: [rueckruf('22V111000')], jetzt: '2026-11-10T10:00:00.000Z',
    }).bericht;
  }
});

describe('Lauf und Meldungen', () => {
  const lauf = () => neuerLauf('lauf-abc12345', { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 }, { anzahl: 50, problemfelder: F });
  it('prüft Meldungen von n8n', () => {
    expect(pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'abruf', status: 'fertig' }] }).ok).toBe(true);
    expect(pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'aufbereitung', status: 'laeuft' }] }).ok).toBe(true);
    expect(pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'hochgeladen', status: 'fertig' }] }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', daten: { buendel: [{ id: 'x' }] } }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', daten: { quelle: { art: 'irgendwas', abgerufenAm: 'x' } } }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', daten: { rueckrufe: [{ kampagne: 'x' }] } }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', daten: { ausgeschlossen: [{ odiNumber: 'x' }] } }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', verlauf: [{ text: 'ok' }] }).ok).toBe(true);
    expect(pruefeMeldung({ runId: 'abc', verlauf: [{ text: '' }] }).ok).toBe(false);
  });
  it('merkt sich die Freigabe-Adresse nur in der Middleware', () => {
    let url = '';
    const neu = wendeMeldungAn(lauf(), { runId: 'x', ereignisse: [{ schritt: 'freigabe', status: 'laeuft' }], daten: { resumeUrl: 'http://n8n/resume/1' } }, (u) => (url = u));
    expect(url).toBe('http://n8n/resume/1');
    expect(neu.warteAufFreigabe).toBe(true);
    expect(JSON.stringify(neu)).not.toContain('resume/1');
  });
  it('stempelt Zeilen des Systemfensters mit der Zeit des Servers, nicht mit der von n8n', () => {
    const jetzt = new Date('2026-11-14T12:00:00.000Z');
    const l = wendeMeldungAn(lauf(), { runId: 'x', verlauf: [{ text: 'Gemini ordnet ein', detail: [{ titel: 'Anfrage', text: 'Frage' }] }] } as never, () => {}, jetzt);
    expect(l.verlauf).toEqual([{ zeit: '2026-11-14T12:00:00.000Z', text: 'Gemini ordnet ein', detail: [{ titel: 'Anfrage', text: 'Frage' }] }]);
    const f = wendeMeldungAn(l, { runId: 'x', fehler: { meldung: 'kaputt' } }, () => {}, jetzt);
    expect(f.verlauf.at(-1)?.text).toBe('Fehler: kaputt');
  });
  it('Fehler markiert den laufenden Schritt; fertig beendet das Warten', () => {
    let l = wendeMeldungAn(lauf(), { runId: 'x', ereignisse: [{ schritt: 'einordnung', status: 'laeuft' }] }, () => {});
    l = wendeMeldungAn(l, { runId: 'x', fehler: { meldung: 'Gemini nicht erreichbar' } }, () => {});
    expect(l.schritte.einordnung).toBe('fehler');
    expect(laufBeendet(l)).toBe(true);
    let m = wendeMeldungAn(lauf(), { runId: 'x', daten: { resumeUrl: 'http://x/1' } }, () => {});
    m = wendeMeldungAn(m, { runId: 'x', ereignisse: [{ schritt: 'freigabe', status: 'fertig' }, { schritt: 'bericht', status: 'fertig' }] }, () => {});
    expect(m.warteAufFreigabe).toBe(false);
    expect(laufBeendet(m)).toBe(true);
  });
});
