/**
 * Messmodus für die Kosten-Nutzen-Rechnung: CSV-Export der Beschwerden für die manuelle Einordnung und der Vergleich
 * von Mensch und KI (prozentuale Übereinstimmung, Cohens Kappa). Benutzt von scripts/export-csv.mjs und scripts/vergleich.mjs.
 */
import { KATEGORIEN, KEIN_BEDIENPROBLEM } from './radar.ts';
import type { Beschwerde, Einordnung } from './typen';

export interface Urteil {
  bedienproblem: boolean;
  kategorie: string;
}

export const CSV_KOPF = ['NHTSA-Nummer', 'Eingegangen', 'Text (Original)', 'Bedienproblem (ja/nein)', 'Kategorie'];

const feld = (x: string) => (/[;"\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);

/** CSV mit Semikolon (Excel in Deutschland) und leeren Spalten für die manuelle Einordnung. */
export function csvExport(beschwerden: Beschwerde[]): string {
  const zeilen = [CSV_KOPF.join(';'), ...beschwerden.map((b) => [String(b.odiNumber), b.eingegangen, b.text, '', ''].map(feld).join(';'))];
  return '﻿' + zeilen.join('\r\n') + '\r\n';
}

/** Liest CSV mit „;“ oder „,“ als Trenner und Anführungszeichen. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const trenner = (t.split('\n', 1)[0].match(/;/g) ?? []).length >= (t.split('\n', 1)[0].match(/,/g) ?? []).length ? ';' : ',';
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let zelle = '';
  let anfuehrung = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (anfuehrung) {
      if (c === '"' && t[i + 1] === '"') (zelle += '"', i++);
      else if (c === '"') anfuehrung = false;
      else zelle += c;
    } else if (c === '"') anfuehrung = true;
    else if (c === trenner) (zeile.push(zelle), (zelle = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      zeile.push(zelle);
      zelle = '';
      if (zeile.some((z) => z.trim() !== '')) zeilen.push(zeile);
      zeile = [];
    } else zelle += c;
  }
  zeile.push(zelle);
  if (zeile.some((z) => z.trim() !== '')) zeilen.push(zeile);
  return zeilen;
}

const JA = ['ja', 'j', 'yes', 'y', '1', 'true', 'x'];
const NEIN = ['nein', 'n', 'no', '0', 'false'];

/**
 * Liest die ausgefüllte CSV. Zeilen ohne Eintrag werden übersprungen. „nein“ ergibt automatisch „Kein Bedienproblem“.
 * Unlesbare Einträge werden gemeldet, nicht geraten.
 */
export function urteileAusCsv(text: string): { urteile: Map<number, Urteil>; probleme: string[]; leer: number } {
  const zeilen = parseCsv(text);
  const urteile = new Map<number, Urteil>();
  const probleme: string[] = [];
  let leer = 0;
  for (const z of zeilen.slice(1)) {
    const odi = Number(z[0]);
    if (!Number.isInteger(odi)) continue;
    const bp = (z[3] ?? '').trim().toLowerCase();
    const kat = (z[4] ?? '').trim();
    if (bp === '' && kat === '') {
      leer++;
      continue;
    }
    const istJa = JA.includes(bp);
    const istNein = NEIN.includes(bp);
    if (!istJa && !istNein) {
      probleme.push(`${odi}: "Bedienproblem" nicht lesbar (${bp || 'leer'})`);
      continue;
    }
    if (istNein) {
      urteile.set(odi, { bedienproblem: false, kategorie: KEIN_BEDIENPROBLEM });
      continue;
    }
    const treffer = KATEGORIEN.find((k) => k.toLowerCase() === kat.toLowerCase());
    if (!treffer || treffer === KEIN_BEDIENPROBLEM) {
      probleme.push(`${odi}: Kategorie fehlt oder ist unbekannt (${kat || 'leer'})`);
      continue;
    }
    urteile.set(odi, { bedienproblem: true, kategorie: treffer });
  }
  return { urteile, probleme, leer };
}

export const urteileAusEinordnungen = (e: Einordnung[]): Map<number, Urteil> =>
  new Map(e.map((x) => [x.odiNumber, { bedienproblem: x.bedienproblem, kategorie: x.kategorie }]));

/** Anteil gleicher Urteile. */
export function uebereinstimmung(a: string[], b: string[]): number {
  if (a.length === 0 || a.length !== b.length) return NaN;
  return a.filter((x, i) => x === b[i]).length / a.length;
}

/**
 * Cohens Kappa: Übereinstimmung bereinigt um die zufällig erwartete. Gibt NaN zurück, wenn sie nicht definiert ist
 * (beide Seiten urteilen durchgehend gleich, dann ist die erwartete Übereinstimmung 1).
 */
export function cohensKappa(a: string[], b: string[]): number {
  if (a.length === 0 || a.length !== b.length) return NaN;
  const n = a.length;
  const po = uebereinstimmung(a, b);
  const werte = new Set([...a, ...b]);
  let pe = 0;
  for (const w of werte) pe += (a.filter((x) => x === w).length / n) * (b.filter((x) => x === w).length / n);
  return pe === 1 ? NaN : (po - pe) / (1 - pe);
}

export interface Vergleich {
  n: number;
  bedienproblem: { uebereinstimmung: number; kappa: number };
  kategorie: { uebereinstimmung: number; kappa: number };
}

/** Vergleicht zwei Urteilssätze auf den Beschwerden, die beide beurteilt haben. */
export function vergleiche(a: Map<number, Urteil>, b: Map<number, Urteil>): Vergleich {
  const gemeinsam = [...a.keys()].filter((k) => b.has(k)).sort((x, y) => x - y);
  const bp = (m: Map<number, Urteil>) => gemeinsam.map((k) => (m.get(k)!.bedienproblem ? 'ja' : 'nein'));
  const kat = (m: Map<number, Urteil>) => gemeinsam.map((k) => m.get(k)!.kategorie);
  return {
    n: gemeinsam.length,
    bedienproblem: { uebereinstimmung: uebereinstimmung(bp(a), bp(b)), kappa: cohensKappa(bp(a), bp(b)) },
    kategorie: { uebereinstimmung: uebereinstimmung(kat(a), kat(b)), kappa: cohensKappa(kat(a), kat(b)) },
  };
}
