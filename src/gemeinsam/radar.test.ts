import { describe, expect, it } from 'vitest';
import { istBuendel, laufBeendet, neuerLauf, pruefeMeldung, wendeMeldungAn } from './lauf';
import {
  KATEGORIEN,
  bildeBuendel,
  datumIso,
  entscheide,
  erstelleProtokoll,
  fahrzeugSchluessel,
  labelSchluessel,
  neuesteBeschwerden,
  normalisiereBeschwerden,
  pruefeEinordnungen,
  pruefeEinordnungenTeil,
  pruefeGruppen,
  pruefeEntscheidungen,
  teileInPakete,
} from './radar';
import type { Beschwerde, Einordnung } from './typen';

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
const einordnung = (odi: number, label: string, kategorie = KATEGORIEN[2], bedienproblem = true): Einordnung => ({
  odiNumber: odi, bedienproblem, kategorie: bedienproblem ? kategorie : 'Kein Bedienproblem', label, kurzfassung: `Kurz ${odi}`, begruendung: 'Weil.',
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

  it('teilt in Pakete und bildet Fahrzeugschlüssel', () => {
    expect(teileInPakete([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(fahrzeugSchluessel({ make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 })).toBe('ford-mustang-mach-e-2022');
  });
});

describe('pruefeEinordnungen', () => {
  const paket = [beschwerde(1), beschwerde(2)];
  const gut = (odi: number, extra: object = {}) => ({ odiNumber: odi, bedienproblem: true, kategorie: KATEGORIEN[0], label: 'Anzeige fällt aus', kurzfassung: 'k', begruendung: 'b', ...extra });

  it('nimmt eine vollständige, widerspruchsfreie Antwort an', () => {
    const r = pruefeEinordnungen(paket, { einordnungen: [gut(1), gut(2, { bedienproblem: false, kategorie: 'Kein Bedienproblem' })] });
    expect(r.ok).toBe(true);
  });

  it.each([
    ['fehlende Beschwerde', { einordnungen: [gut(1)] }],
    ['doppelte Beschwerde', { einordnungen: [gut(1), gut(1), gut(2)] }],
    ['unbekannte Kategorie', { einordnungen: [gut(1), gut(2, { kategorie: 'Etwas anderes' })] }],
    ['Widerspruch Bedienproblem und Kategorie', { einordnungen: [gut(1), gut(2, { bedienproblem: false })] }],
    ['leeres Label', { einordnungen: [gut(1), gut(2, { label: ' ' })] }],
    ['zusätzliche Beschwerde', { einordnungen: [gut(1), gut(2), gut(3)] }],
    ['keine Liste', { daten: [] }],
  ])('lehnt ab: %s', (_name, antwort) => {
    expect(pruefeEinordnungen(paket, antwort).ok).toBe(false);
  });
});

describe('Teilweise Einordnung und Gruppierung', () => {
  const paket = [beschwerde(1), beschwerde(2), beschwerde(3)];
  const gut = (odi: number) => ({ odiNumber: odi, bedienproblem: true, kategorie: KATEGORIEN[0], label: 'Anzeige fällt aus', kurzfassung: 'k', begruendung: 'b' });

  it('meldet ausgelassene Beschwerden getrennt von echten Fehlern', () => {
    const r = pruefeEinordnungenTeil(paket, { einordnungen: [gut(1), gut(3)] });
    expect(r).toMatchObject({ fehler: null, fehlend: [2] });
    expect(r.einordnungen.map((e) => e.odiNumber)).toEqual([1, 3]);
    expect(pruefeEinordnungenTeil(paket, { einordnungen: [gut(1), gut(1), gut(2), gut(3)] }).fehler).toContain('mehrfach');
    expect(pruefeEinordnungenTeil(paket, { einordnungen: [gut(1), gut(2), gut(3), gut(9)] }).fehler).toContain('nicht im Paket');
    expect(pruefeEinordnungen(paket, { einordnungen: [gut(1), gut(3)] }).ok).toBe(false);
  });

  const ein = [einordnung(1, 'Warnung A', KATEGORIEN[1]), einordnung(2, 'Warnung B', KATEGORIEN[1]), einordnung(3, 'Kamera ohne Bild', KATEGORIEN[0])];

  it('prüft die Gruppierung streng: jede Beschwerde genau einmal, nichts Unbekanntes', () => {
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'Warnungen', odiNummern: [1, 2] }, { label: 'Kamera', odiNummern: [3] }] }).ok).toBe(true);
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'Warnungen', odiNummern: [1, 2] }] }).ok).toBe(false);
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'W', odiNummern: [1, 2] }, { label: 'K', odiNummern: [2, 3] }] }).ok).toBe(false);
    expect(pruefeGruppen(ein, { gruppen: [{ label: 'W', odiNummern: [1, 2, 3, 99] }] }).ok).toBe(false);
    expect(pruefeGruppen(ein, { gruppen: [{ label: ' ', odiNummern: [1, 2, 3] }] }).ok).toBe(false);
  });

  it('bildet Bündel aus Gruppen und teilt eine Gruppe mit gemischten Kategorien nach Kategorie', () => {
    const beschwerden = [beschwerde(1, { unfall: true }), beschwerde(2), beschwerde(3)];
    const gut = bildeBuendel(beschwerden, ein, [{ label: 'Warnung bei Ausfall unklar', odiNummern: [1, 2] }, { label: 'Kamera ohne Bild', odiNummern: [3] }]);
    expect(gut.map((b) => [b.label, b.anzahl, b.mitUnfall])).toEqual([['Warnung bei Ausfall unklar', 2, 1], ['Kamera ohne Bild', 1, 0]]);
    const gemischt = bildeBuendel(beschwerden, ein, [{ label: 'Alles', odiNummern: [1, 2, 3] }]);
    expect(gemischt.map((b) => [b.kategorie, b.anzahl])).toEqual([[KATEGORIEN[1], 2], [KATEGORIEN[0], 1]]);
  });
});

describe('Bündel', () => {
  const beschwerden = [
    beschwerde(1, { unfall: true }), beschwerde(2), beschwerde(3, { verletzte: 1 }), beschwerde(4), beschwerde(5), beschwerde(6),
  ];
  const einordnungen = [
    einordnung(1, 'Touchscreen reagiert nicht', KATEGORIEN[2]),
    einordnung(2, 'Touchscreen reagiert nicht.', KATEGORIEN[2]), // gleiches Label bis auf Satzzeichen
    einordnung(3, 'Touchscreen reagiert nicht', KATEGORIEN[2]),
    einordnung(4, 'Kamera ohne Bild', KATEGORIEN[0]),
    einordnung(5, 'Türschloss defekt', '', false),
    einordnung(6, 'Touchscreen reagiert nicht', KATEGORIEN[5]), // gleiches Label, andere Kategorie: eigenes Bündel
  ];

  it('fasst nach Kategorie und Label zusammen, sortiert nach Anzahl und zählt Unfälle aus den NHTSA-Feldern', () => {
    const b = bildeBuendel(beschwerden, einordnungen);
    expect(b.map((x) => [x.label, x.anzahl, x.mitUnfall])).toEqual([
      ['Touchscreen reagiert nicht', 3, 2],
      ['Kamera ohne Bild', 1, 0],
      ['Touchscreen reagiert nicht', 1, 0],
    ]);
    expect(b[0].beschwerden[0].original).toBe('Original 1');
    expect(b.every(istBuendel)).toBe(true);
    expect(labelSchluessel('Touchscreen reagiert nicht.')).toBe(labelSchluessel('touchscreen  reagiert NICHT'));
  });

  it('Beschwerden ohne Bedienproblem kommen in kein Bündel', () => {
    expect(bildeBuendel(beschwerden, einordnungen).flatMap((b) => b.beschwerden.map((x) => x.odiNumber))).not.toContain(5);
  });

  const buendel = bildeBuendel(beschwerden, einordnungen);

  it('verlangt eine eindeutige Entscheidung je Bündel und prüft Kategorien', () => {
    expect(pruefeEntscheidungen(buendel, [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt' }]).ok).toBe(false);
    const alle = buendel.map((b) => ({ buendelId: b.id, entscheidung: 'bestaetigt' }));
    expect(pruefeEntscheidungen(buendel, alle).ok).toBe(true);
    expect(pruefeEntscheidungen(buendel, [...alle, { buendelId: 'buendel-1', entscheidung: 'verworfen' }]).ok).toBe(false);
    expect(pruefeEntscheidungen(buendel, alle.map((e) => ({ ...e, kategorie: 'Erfunden' }))).ok).toBe(false);
    expect(pruefeEntscheidungen(buendel, alle.map((e) => ({ ...e, kategorie: 'Kein Bedienproblem' }))).ok).toBe(false);
  });

  it('protokolliert Korrekturen und nimmt nur bestätigte Bündel in den Bericht', () => {
    const p = pruefeEntscheidungen(buendel, [
      { buendelId: 'buendel-1', entscheidung: 'bestaetigt', kategorie: KATEGORIEN[4] },
      { buendelId: 'buendel-2', entscheidung: 'verworfen', kategorie: KATEGORIEN[1] },
      { buendelId: 'buendel-3', entscheidung: 'bestaetigt' },
    ]);
    if (!p.ok) throw new Error(p.fehler);
    const e = entscheide(buendel, p.entscheidungen, '2026-11-10T10:00:00.000Z');
    expect(e[0]).toMatchObject({ kategorie: KATEGORIEN[4], urspruenglicheKategorie: KATEGORIEN[2], kategorieGeaendert: true });
    // Ein verworfenes Bündel behält die Kategorie der KI: Eine Änderung gilt nur für bestätigte.
    expect(e[1]).toMatchObject({ entscheidung: 'verworfen', kategorieGeaendert: false });
    const protokoll = erstelleProtokoll({
      runId: 'lauf-test', modell: 'm', fahrzeug: { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 },
      quelle: { art: 'cache', abgerufenAm: '2026-11-01T08:00:00.000Z' }, einordnungen, buendel: e, jetzt: '2026-11-10T10:00:00.000Z',
    });
    expect(protokoll.zusammenfassung).toMatchObject({ beschwerden: 6, bedienprobleme: 5, buendel: 3, bestaetigt: 2, verworfen: 1, kategorieGeaendert: 1 });
    expect(protokoll.bericht).toContain('Zwischengespeicherte Daten vom');
    expect(protokoll.bericht).toContain('Touchscreen reagiert nicht');
    expect(protokoll.bericht).not.toContain('Kamera ohne Bild'); // verworfen
    expect(protokoll.bericht).toContain('von der Ingenieurin geändert');
    expect(protokoll.bericht.startsWith('<!doctype html>')).toBe(true);
  });
});

describe('Bericht', () => {
  it('maskiert fremde Texte, damit kein HTML aus Beschwerden oder KI-Antworten im Bericht landet', () => {
    const b = bildeBuendel([beschwerde(1)], [{ ...einordnung(1, '<script>alert(1)</script> & "x"') }]);
    const e = entscheide(b, [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt' }], '2026-11-10T10:00:00.000Z');
    const html = erstelleProtokoll({ runId: 'r', modell: 'm', fahrzeug: { make: 'Ford', model: 'X', modelYear: 2022 }, quelle: { art: 'live', abgerufenAm: '2026-11-10T09:00:00.000Z' }, einordnungen: [einordnung(1, 'x')], buendel: e, jetzt: '2026-11-10T10:00:00.000Z' }).bericht;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;');
  });
});

describe('Lauf und Meldungen', () => {
  const lauf = () => neuerLauf('lauf-abc12345', { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 });
  it('prüft Meldungen von n8n', () => {
    expect(pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'abruf', status: 'fertig' }] }).ok).toBe(true);
    expect(pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'hochgeladen', status: 'fertig' }] }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', daten: { buendel: [{ id: 'x' }] } }).ok).toBe(false);
    expect(pruefeMeldung({ runId: 'abc', daten: { quelle: { art: 'irgendwas', abgerufenAm: 'x' } } }).ok).toBe(false);
  });
  it('merkt sich die Freigabe-Adresse nur in der Middleware', () => {
    let url = '';
    const neu = wendeMeldungAn(lauf(), { runId: 'x', ereignisse: [{ schritt: 'freigabe', status: 'laeuft' }], daten: { resumeUrl: 'http://n8n/resume/1' } }, (u) => (url = u));
    expect(url).toBe('http://n8n/resume/1');
    expect(neu.warteAufFreigabe).toBe(true);
    expect(JSON.stringify(neu)).not.toContain('resume/1');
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
