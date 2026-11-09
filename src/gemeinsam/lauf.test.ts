import { describe, expect, it } from 'vitest';
import { cards } from '../cockpit/data/cards';
import { baueKatalog } from './katalog';
import { laufBeendet, neuerLauf, pruefeFreigabe, pruefeMeldung, wendeMeldungAn } from './lauf';
import type { Befund } from './typen';

const befund = (id: string): Befund => ({
  id,
  vorgabeId: 'kontrast',
  vorgabe: 'Kontrast und Lesbarkeit',
  bewertung: 'verletzt',
  begruendung: 'x',
  beleg: 'y',
  szenario: { titel: 't', ablauf: 'a', folge: 'f' },
  schwere: 4,
  wahrscheinlichkeit: 3,
  risiko: 'hoch',
  risikoBegruendung: 'r',
  rueckrufStatus: 'keiner',
  rueckruf: null,
  suchbegriffe: [],
});

describe('Prüfkatalog', () => {
  it('enthält alle 11 Vorgaben und kennzeichnet nur die Akustik als nicht visuell prüfbar', () => {
    const katalog = baueKatalog(cards);
    expect(katalog).toHaveLength(11);
    expect(katalog.filter((k) => k.pruefbarkeit === 'nicht-visuell').map((k) => k.id)).toEqual(['akustik']);
  });
});

describe('pruefeMeldung', () => {
  it('nimmt eine gültige Nachricht an', () => {
    const r = pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'hochgeladen', status: 'fertig' }] });
    expect(r.ok).toBe(true);
  });
  it('lehnt unbekannte Schritte und fehlende runId ab', () => {
    expect(pruefeMeldung({ runId: 'abc', ereignisse: [{ schritt: 'gibtsnicht', status: 'fertig' }] }).ok).toBe(false);
    expect(pruefeMeldung({ ereignisse: [] }).ok).toBe(false);
    expect(pruefeMeldung('text').ok).toBe(false);
  });
  it('lehnt Befunde mit falscher Form ab', () => {
    expect(pruefeMeldung({ runId: 'abc', daten: { befunde: [{ id: 'x' }] } }).ok).toBe(false);
  });
});

describe('wendeMeldungAn', () => {
  it('übernimmt Ereignisse und merkt sich die Freigabe-Adresse nur in der Middleware', () => {
    const lauf = neuerLauf('abc', 'text', [], true);
    let gemerkt = '';
    const neu = wendeMeldungAn(
      lauf,
      { runId: 'abc', ereignisse: [{ schritt: 'freigabe', status: 'laeuft' }], daten: { befunde: [befund('b1')], resumeUrl: 'http://n8n/resume/1' } },
      (u) => (gemerkt = u),
    );
    expect(gemerkt).toBe('http://n8n/resume/1');
    expect(neu.warteAufFreigabe).toBe(true);
    expect(JSON.stringify(neu)).not.toContain('resume/1');
    expect(lauf.warteAufFreigabe).toBe(false);
  });
  it('markiert den laufenden Schritt bei einem Fehler und beendet den Lauf', () => {
    let lauf = neuerLauf('abc', 't', [], true);
    lauf = wendeMeldungAn(lauf, { runId: 'abc', ereignisse: [{ schritt: 'ki-pruefung', status: 'laeuft' }] }, () => {});
    lauf = wendeMeldungAn(lauf, { runId: 'abc', fehler: { meldung: 'Gemini nicht erreichbar' } }, () => {});
    expect(lauf.schritte['ki-pruefung']).toBe('fehler');
    expect(laufBeendet(lauf)).toBe(true);
  });
  it('beendet das Warten, wenn die Freigabe fertig ist', () => {
    let lauf = neuerLauf('abc', 't', [], true);
    lauf = wendeMeldungAn(lauf, { runId: 'abc', daten: { resumeUrl: 'http://x/1' } }, () => {});
    expect(lauf.warteAufFreigabe).toBe(true);
    lauf = wendeMeldungAn(lauf, { runId: 'abc', ereignisse: [{ schritt: 'freigabe', status: 'fertig' }, { schritt: 'fertig', status: 'fertig' }] }, () => {});
    expect(lauf.warteAufFreigabe).toBe(false);
    expect(laufBeendet(lauf)).toBe(true);
  });
});

describe('pruefeFreigabe', () => {
  const befunde = [befund('b1'), befund('b2')];
  it('verlangt eine Entscheidung für jeden Befund', () => {
    const r = pruefeFreigabe(befunde, [{ befundId: 'b1', entscheidung: 'bestaetigt' }]);
    expect(r.ok).toBe(false);
  });
  it('lehnt doppelte, unbekannte und ungültige Entscheidungen ab', () => {
    expect(pruefeFreigabe(befunde, [{ befundId: 'b1', entscheidung: 'bestaetigt' }, { befundId: 'b1', entscheidung: 'verworfen' }]).ok).toBe(false);
    expect(pruefeFreigabe(befunde, [{ befundId: 'zzz', entscheidung: 'bestaetigt' }]).ok).toBe(false);
    expect(pruefeFreigabe(befunde, [{ befundId: 'b1', entscheidung: 'vielleicht' }]).ok).toBe(false);
  });
  it('akzeptiert vollständige Entscheidungen', () => {
    const r = pruefeFreigabe(befunde, [
      { befundId: 'b1', entscheidung: 'bestaetigt' },
      { befundId: 'b2', entscheidung: 'verworfen' },
    ]);
    expect(r.ok).toBe(true);
  });
});
