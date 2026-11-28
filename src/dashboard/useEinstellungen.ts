import { useCallback, useState } from 'react';
import { ANZAHL_STANDARD, FAHRZEUGE, MAX_BESCHWERDEN, STANDARD_PROBLEMFELDER, monateZurueck, pruefeEinstellungen, pruefeProblemfelder, ZEITRAUM_MONATE } from '../gemeinsam/radar';
import type { Einstellungen } from '../gemeinsam/typen';

const SCHLUESSEL = 'beschwerde-radar-einstellungen-v2';

/** Zeitraum, aus dem die Beschwerden stammen. „monate“ gilt vom Tag des Starts aus gerechnet, „eigen“ sind feste Tage. */
export type Zeitraum = { art: 'alle' } | { art: 'monate'; monate: number } | { art: 'eigen'; von: string; bis: string };

export interface Auswahl {
  /** Index in FAHRZEUGE */
  fahrzeug: number;
  /** Menge und Problemfelder (die Grenzen des Zeitraums kommen erst beim Start dazu) */
  einstellungen: Einstellungen;
  /** Entweder die neuesten N Beschwerden oder alle aus einem Zeitraum */
  art: 'anzahl' | 'zeitraum';
  zeitraum: Zeitraum;
}

const STANDARDFELDER = 'honberg-insight-standardfelder';

/** Die in diesem Browser festgelegten Standard-Problemfelder, sonst die ursprüngliche Vorgabe. */
export function leseStandardfelder(): string[] {
  try {
    const geprueft = pruefeProblemfelder(JSON.parse(window.localStorage.getItem(STANDARDFELDER) ?? 'null'));
    if (geprueft.ok) return geprueft.problemfelder;
  } catch {
    /* kein gültiger Eintrag */
  }
  return STANDARD_PROBLEMFELDER;
}

export function merkeStandardfelder(felder: string[]) {
  try {
    window.localStorage.setItem(STANDARDFELDER, JSON.stringify(felder));
  } catch {
    /* ohne Speicher gilt der Standard nur, solange der Dialog offen ist */
  }
}

const standardAuswahl = (): Auswahl => ({ fahrzeug: 0, einstellungen: { anzahl: ANZAHL_STANDARD, problemfelder: leseStandardfelder() }, art: 'anzahl', zeitraum: { art: 'alle' } });

const istTag = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));

function lieseZeitraum(x: unknown): Zeitraum {
  const z = x as { art?: string; monate?: unknown; von?: unknown; bis?: unknown } | null;
  if (z?.art === 'monate' && typeof z.monate === 'number' && ZEITRAUM_MONATE.includes(z.monate)) return { art: 'monate', monate: z.monate };
  if (z?.art === 'eigen' && istTag(z.von) && istTag(z.bis) && z.von <= z.bis) return { art: 'eigen', von: z.von, bis: z.bis };
  return { art: 'alle' };
}

/** Liest die gemerkte Auswahl. Der Speicher des Browsers kann fehlen oder gesperrt sein, dann gilt der Standard. */
function lese(): Auswahl {
  try {
    const roh = JSON.parse(window.localStorage.getItem(SCHLUESSEL) ?? 'null');
    const geprueft = pruefeEinstellungen(roh?.einstellungen);
    if (geprueft.ok && Number.isInteger(roh.fahrzeug) && roh.fahrzeug >= 0 && roh.fahrzeug < FAHRZEUGE.length) {
      return { fahrzeug: roh.fahrzeug, einstellungen: geprueft.einstellungen, art: roh.art === 'zeitraum' ? 'zeitraum' : 'anzahl', zeitraum: lieseZeitraum(roh.zeitraum) };
    }
  } catch {
    /* kein gültiger Eintrag */
  }
  return standardAuswahl();
}

/** Die Grenzen des Zeitraums als Tage, so wie der Workflow sie bekommt. */
export function grenzen(z: Zeitraum, heute = new Date()): { von?: string; bis?: string } {
  if (z.art === 'monate') return { von: monateZurueck(heute, z.monate) };
  if (z.art === 'eigen') return { von: z.von, bis: z.bis };
  return {};
}

export const zeitraumText = (z: Zeitraum): string =>
  z.art === 'alle' ? 'aus dem gesamten Bestand' : z.art === 'monate' ? `der letzten ${z.monate} Monate` : `vom ${z.von.split('-').reverse().join('.')} bis ${z.bis.split('-').reverse().join('.')}`;

/**
 * Menge, Problemfelder und Zeitraum für einen Start. Bei „Zeitraum“ zählen alle Beschwerden darin, höchstens MAX_BESCHWERDEN;
 * bei „Anzahl“ die neuesten N ohne Zeitgrenze.
 */
export const fuerStart = ({ art, einstellungen: { anzahl, problemfelder }, zeitraum }: Auswahl): Einstellungen =>
  art === 'anzahl' ? { anzahl, problemfelder } : { anzahl: MAX_BESCHWERDEN, problemfelder, ...grenzen(zeitraum) };

/** Fahrzeug, Menge, Zeitraum und Problemfelder, im Browser gemerkt (nur für diese Person, nicht geteilt). */
export function useEinstellungen() {
  const [auswahl, setAuswahl] = useState<Auswahl>(lese);
  const aendere = useCallback((neu: Auswahl) => {
    setAuswahl(neu);
    try {
      window.localStorage.setItem(SCHLUESSEL, JSON.stringify(neu));
    } catch {
      /* ohne Speicher gilt die Einstellung bis zum Neuladen */
    }
  }, []);
  return { auswahl, aendere };
}
