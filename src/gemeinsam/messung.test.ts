import { describe, expect, it } from 'vitest';
import { STANDARD_PROBLEMFELDER as KATEGORIEN } from './radar';
import { cohensKappa, csvExport, parseCsv, uebereinstimmung, urteileAusCsv, vergleiche } from './messung';
import type { Beschwerde } from './typen';

const b = (odi: number, text: string): Beschwerde => ({ odiNumber: odi, eingegangen: '2026-01-02', vorfall: null, text, komponenten: '', unfall: false, feuer: false, verletzte: 0, tote: 0 });

describe('Cohens Kappa', () => {
  it('kennt die Eckfälle', () => {
    expect(cohensKappa(['a', 'b', 'a', 'b'], ['a', 'b', 'a', 'b'])).toBe(1);
    expect(cohensKappa(['ja', 'ja', 'nein', 'nein'], ['ja', 'nein', 'ja', 'nein'])).toBeCloseTo(0, 10);
    expect(cohensKappa(['ja', 'ja', 'ja', 'nein'], ['ja', 'ja', 'nein', 'nein'])).toBeCloseTo(0.5, 10);
    expect(cohensKappa(['ja', 'ja'], ['ja', 'ja'])).toBeNaN(); // keine Streuung: nicht definiert
    expect(uebereinstimmung(['a', 'b'], ['a', 'c'])).toBe(0.5);
  });
});

describe('CSV', () => {
  it('exportiert mit leeren Spalten und liest es wieder (Semikolon, Anführungszeichen, Zeilenumbruch im Text)', () => {
    const csv = csvExport([b(1, 'Der "Bildschirm"; er friert ein.\nOft.'), b(2, 'Tür')]);
    const zeilen = parseCsv(csv);
    expect(zeilen[0]).toHaveLength(5);
    expect(zeilen[1][2]).toBe('Der "Bildschirm"; er friert ein.\nOft.');
    expect(zeilen[1][3]).toBe('');
  });

  it('liest ausgefüllte Zeilen, überspringt leere und meldet Unlesbares', () => {
    const csv = ['NHTSA-Nummer;Eingegangen;Text;Bedienproblem (ja/nein);Kategorie', '1;x;t;ja;Anzeige fällt aus oder ist unlesbar', '2;x;t;Nein;', '3;x;t;;', '4;x;t;vielleicht;', '5;x;t;ja;Erfunden', '6;x;t;ja;kein bedienproblem'].join('\r\n');
    const r = urteileAusCsv(csv);
    expect([...r.urteile.keys()]).toEqual([1, 2]);
    expect(r.urteile.get(2)).toEqual({ bedienproblem: false, kategorie: 'Außerhalb unseres Bereichs' });
    expect(r.leer).toBe(1);
    expect(r.probleme).toHaveLength(3);
  });
});

describe('vergleiche', () => {
  it('vergleicht nur Beschwerden, die beide beurteilt haben', () => {
    const u = (bp: boolean, k: string) => ({ bedienproblem: bp, kategorie: bp ? k : 'Kein Bedienproblem' });
    const mensch = new Map([[1, u(true, KATEGORIEN[0])], [2, u(false, '')], [3, u(true, KATEGORIEN[1])], [9, u(true, KATEGORIEN[2])]]);
    const ki = new Map([[1, u(true, KATEGORIEN[0])], [2, u(true, KATEGORIEN[5])], [3, u(true, KATEGORIEN[2])], [4, u(false, '')]]);
    const v = vergleiche(mensch, ki);
    expect(v.n).toBe(3);
    expect(v.bedienproblem.uebereinstimmung).toBeCloseTo(2 / 3);
    expect(v.kategorie.uebereinstimmung).toBeCloseTo(1 / 3);
  });
});
