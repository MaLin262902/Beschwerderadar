import { describe, expect, it } from 'vitest';
import { GLOSSAR, vorkommendeBegriffe } from './glossar';

const namen = (t: string) => vorkommendeBegriffe(t).map((b) => b.begriff);

describe('Fachbegriffe', () => {
  it('zeigt nur, was in den Texten vorkommt, auch bei englischen Originalen', () => {
    expect(namen('')).toEqual([]);
    expect(namen('While using Full Self-Driving the car had a phantom brake event.')).toEqual(['FSD', 'Phantombremsung']);
    expect(namen('Das Kombiinstrument bleibt nach dem OTA-Update dunkel (GPS).')).toEqual(['Kombiinstrument', 'OTA', 'GPS / GNSS']);
  });

  it('hält kurze Abkürzungen nicht für Wortteile', () => {
    expect(namen('The car can regenerate; hudson, accident, every, odd.')).toEqual([]);
  });

  it('jeder Begriff hat ein Muster ohne den Schalter g (sonst wäre die Suche zustandsbehaftet)', () => {
    expect(GLOSSAR.every((b) => b.muster instanceof RegExp && !b.muster.global)).toBe(true);
  });
});
