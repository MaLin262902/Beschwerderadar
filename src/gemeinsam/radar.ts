/**
 * Fachlogik des Beschwerde-Radars: Beschwerden normalisieren, Antworten der KI prüfen, Bündel bilden, Bericht schreiben.
 * Diese Datei ist die einzige Quelle: Die Tests prüfen sie direkt, der Generator (scripts/baue-workflow.mjs) bettet sie
 * in die Code-Knoten von n8n ein, und die Skripte für den Messmodus benutzen sie ebenfalls. Deshalb nur reine Funktionen
 * ohne Importe außer Typen.
 */
import type { Beschwerde, Buendel, Einordnung, EntschiedenesBuendel, Entscheidung, Fahrzeug, Protokoll, Quelle } from './typen';

export const KATEGORIEN = [
  'Anzeige fällt aus oder ist unlesbar',
  'Warnung oder Meldung unklar oder fehlt',
  'Bedienung reagiert nicht (Touch, Tasten)',
  'Zustand des Assistenzsystems unklar',
  'Sprachsteuerung und Infotainment',
  'Sonstiges Bedienproblem',
  'Kein Bedienproblem',
];
export const KEIN_BEDIENPROBLEM = 'Kein Bedienproblem';

export const MAX_BESCHWERDEN = 50;
export const PAKETGROESSE = 10;

/** Fahrzeuge zur Auswahl im Dashboard. Das erste ist die Voreinstellung. */
export const FAHRZEUGE: Fahrzeug[] = [
  { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 },
  { make: 'Volkswagen', model: 'ID.4', modelYear: 2022 },
  { make: 'Hyundai', model: 'Ioniq 5', modelYear: 2023 },
  { make: 'Tesla', model: 'Model 3', modelYear: 2023 },
  { make: 'Toyota', model: 'RAV4', modelYear: 2023 },
  { make: 'Chevrolet', model: 'Bolt EV', modelYear: 2022 },
];

export function fahrzeugSchluessel(f: Fahrzeug): string {
  return `${f.make}-${f.model}-${f.modelYear}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** „MM/TT/JJJJ“ der NHTSA in ISO. Gibt null zurück, wenn das Datum nicht lesbar ist. */
export function datumIso(nhtsa: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(nhtsa ?? ''));
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
}

/** Wandelt die Antwort der NHTSA in Beschwerden um. Datensätze ohne Nummer, Text oder lesbares Datum fallen weg. */
export function normalisiereBeschwerden(rohe: unknown): Beschwerde[] {
  if (!Array.isArray(rohe)) return [];
  const liste: Beschwerde[] = [];
  for (const r of rohe as Record<string, unknown>[]) {
    const eingegangen = datumIso(r?.dateComplaintFiled);
    const text = typeof r?.summary === 'string' ? r.summary.replace(/\s+/g, ' ').trim() : '';
    if (typeof r?.odiNumber !== 'number' || !eingegangen || !text) continue;
    liste.push({
      odiNumber: r.odiNumber,
      eingegangen,
      vorfall: datumIso(r.dateOfIncident),
      text,
      komponenten: typeof r.components === 'string' ? r.components : '',
      unfall: r.crash === true,
      feuer: r.fire === true,
      verletzte: typeof r.numberOfInjuries === 'number' ? r.numberOfInjuries : 0,
      tote: typeof r.numberOfDeaths === 'number' ? r.numberOfDeaths : 0,
    });
  }
  return liste;
}

/** Die neuesten `n` Beschwerden nach Eingangsdatum, bei gleichem Datum die mit der höheren Nummer zuerst. */
export function neuesteBeschwerden(beschwerden: Beschwerde[], n = MAX_BESCHWERDEN): Beschwerde[] {
  return [...beschwerden]
    .sort((a, b) => (a.eingegangen === b.eingegangen ? b.odiNumber - a.odiNumber : a.eingegangen < b.eingegangen ? 1 : -1))
    .slice(0, n);
}

export function teileInPakete<T>(liste: T[], groesse = PAKETGROESSE): T[][] {
  const pakete: T[][] = [];
  for (let i = 0; i < liste.length; i += groesse) pakete.push(liste.slice(i, i + groesse));
  return pakete;
}

/** Ob die NHTSA zu dieser Beschwerde einen Unfall, Verletzte oder Tote meldet. */
export const hatUnfall = (b: Pick<Beschwerde, 'unfall' | 'verletzte' | 'tote'>) => b.unfall || b.verletzte > 0 || b.tote > 0;

const istText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;

/**
 * Prüft die Antwort der KI für ein Paket. Alles, was nicht eindeutig ist, ist ein Fehler: fehlende oder doppelte
 * Beschwerden, unbekannte Kategorien, ein Widerspruch zwischen „Bedienproblem“ und Kategorie, leere Texte.
 */
export function pruefeEinordnungen(paket: Beschwerde[], antwort: unknown): { ok: true; einordnungen: Einordnung[] } | { ok: false; fehler: string } {
  const liste = (antwort as { einordnungen?: unknown })?.einordnungen;
  if (!Array.isArray(liste)) return { ok: false, fehler: 'Die Liste "einordnungen" fehlt.' };
  const probleme: string[] = [];
  const ergebnis: Einordnung[] = [];
  for (const b of paket) {
    const treffer = (liste as Record<string, unknown>[]).filter((e) => e && e.odiNumber === b.odiNumber);
    if (treffer.length !== 1) {
      probleme.push(`Beschwerde ${b.odiNumber} ${treffer.length === 0 ? 'fehlt' : 'kommt mehrfach vor'}`);
      continue;
    }
    const e = treffer[0];
    if (typeof e.bedienproblem !== 'boolean') probleme.push(`${b.odiNumber}: "bedienproblem" ist kein Ja/Nein`);
    else if (!KATEGORIEN.includes(e.kategorie as string)) probleme.push(`${b.odiNumber}: Kategorie unbekannt`);
    else if (e.bedienproblem === (e.kategorie === KEIN_BEDIENPROBLEM)) probleme.push(`${b.odiNumber}: Bedienproblem und Kategorie widersprechen sich`);
    else if (![e.label, e.kurzfassung, e.begruendung].every(istText)) probleme.push(`${b.odiNumber}: Label, Kurzfassung oder Begründung fehlt`);
    else {
      ergebnis.push({
        odiNumber: b.odiNumber,
        bedienproblem: e.bedienproblem as boolean,
        kategorie: e.kategorie as string,
        label: (e.label as string).trim(),
        kurzfassung: (e.kurzfassung as string).trim(),
        begruendung: (e.begruendung as string).trim(),
      });
    }
  }
  if (liste.length > paket.length) probleme.push('Die KI hat mehr Einordnungen geliefert als Beschwerden im Paket');
  if (probleme.length > 0) return { ok: false, fehler: probleme.slice(0, 4).join('; ') + '.' };
  return { ok: true, einordnungen: ergebnis };
}

/** Vergleichsschlüssel für Labels: Groß-/Kleinschreibung, Satzzeichen und Mehrfach-Leerzeichen spielen keine Rolle. */
export function labelSchluessel(label: string): string {
  return label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/**
 * Fasst Bedienprobleme zu Bündeln zusammen (gleiche Kategorie und gleiches Label). Sortiert nach Anzahl, dann nach
 * Beschwerden mit Unfall. Beschwerden ohne Einordnung oder ohne Bedienproblem kommen nicht in ein Bündel.
 */
export function bildeBuendel(beschwerden: Beschwerde[], einordnungen: Einordnung[]): Buendel[] {
  const nachNummer = new Map(einordnungen.map((e) => [e.odiNumber, e]));
  type Gruppe = { kategorie: string; labels: Map<string, number>; eintraege: Buendel['beschwerden'] };
  const gruppen = new Map<string, Gruppe>();
  for (const b of beschwerden) {
    const e = nachNummer.get(b.odiNumber);
    if (!e || !e.bedienproblem) continue;
    const schluessel = e.kategorie + '|' + labelSchluessel(e.label);
    const g: Gruppe = gruppen.get(schluessel) ?? { kategorie: e.kategorie, labels: new Map(), eintraege: [] };
    g.labels.set(e.label, (g.labels.get(e.label) ?? 0) + 1);
    g.eintraege.push({
      odiNumber: b.odiNumber,
      eingegangen: b.eingegangen,
      kurzfassung: e.kurzfassung,
      begruendung: e.begruendung,
      original: b.text,
      unfall: b.unfall,
      verletzte: b.verletzte,
      tote: b.tote,
    });
    gruppen.set(schluessel, g);
  }
  const buendel = [...gruppen.values()].map((g) => ({
    kategorie: g.kategorie,
    // Das häufigste Label, bei Gleichstand das zuerst vergebene
    label: [...g.labels.entries()].sort((a, b) => b[1] - a[1])[0][0],
    anzahl: g.eintraege.length,
    mitUnfall: g.eintraege.filter(hatUnfall).length,
    beschwerden: g.eintraege,
  }));
  buendel.sort((a, b) => b.anzahl - a.anzahl || b.mitUnfall - a.mitUnfall || a.label.localeCompare(b.label, 'de'));
  return buendel.map((b, i) => ({ id: `buendel-${i + 1}`, ...b }));
}

/** Prüft die Entscheidungen des Menschen: jedes Bündel genau einmal, gültige Kategorie bei Änderung. */
export function pruefeEntscheidungen(buendel: Buendel[], entscheidungen: unknown): { ok: true; entscheidungen: Entscheidung[] } | { ok: false; fehler: string } {
  if (!Array.isArray(entscheidungen)) return { ok: false, fehler: 'entscheidungen fehlt' };
  const liste: Entscheidung[] = [];
  for (const e of entscheidungen as Record<string, unknown>[]) {
    if (!e || typeof e.buendelId !== 'string' || (e.entscheidung !== 'bestaetigt' && e.entscheidung !== 'verworfen')) {
      return { ok: false, fehler: `Ungültige Entscheidung: ${JSON.stringify(e)}` };
    }
    if (e.kategorie !== undefined && (!KATEGORIEN.includes(e.kategorie as string) || e.kategorie === KEIN_BEDIENPROBLEM)) {
      return { ok: false, fehler: `Ungültige Kategorie: ${JSON.stringify(e.kategorie)}` };
    }
    liste.push({ buendelId: e.buendelId, entscheidung: e.entscheidung, ...(e.kategorie ? { kategorie: e.kategorie as string } : {}) });
  }
  const ids = new Set(buendel.map((b) => b.id));
  const gesehen = new Set<string>();
  for (const e of liste) {
    if (!ids.has(e.buendelId)) return { ok: false, fehler: `Unbekanntes Bündel: ${e.buendelId}` };
    if (gesehen.has(e.buendelId)) return { ok: false, fehler: 'Ein Bündel wurde mehrfach entschieden' };
    gesehen.add(e.buendelId);
  }
  const offen = [...ids].filter((id) => !gesehen.has(id));
  if (offen.length > 0) return { ok: false, fehler: `Noch nicht entschieden: ${offen.join(', ')}` };
  return { ok: true, entscheidungen: liste };
}

/** Wendet die Entscheidungen an. Korrekturen (geänderte Kategorie) werden festgehalten. */
export function entscheide(buendel: Buendel[], entscheidungen: Entscheidung[], jetzt: string): EntschiedenesBuendel[] {
  return buendel.map((b) => {
    const e = entscheidungen.find((x) => x.buendelId === b.id)!;
    const neu = e.entscheidung === 'bestaetigt' && e.kategorie && e.kategorie !== b.kategorie ? e.kategorie : b.kategorie;
    return { ...b, kategorie: neu, entscheidung: e.entscheidung, urspruenglicheKategorie: b.kategorie, kategorieGeaendert: neu !== b.kategorie, entschiedenAm: jetzt };
  });
}

const datumDe = (iso: string) => new Date(iso).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });

/** Bericht in Markdown. Nur bestätigte Bündel, mit der vom Menschen festgelegten Kategorie. */
export function erstelleBericht(p: Omit<Protokoll, 'bericht'>): string {
  const f = p.fahrzeug;
  const bestaetigt = p.buendel.filter((b) => b.entscheidung === 'bestaetigt');
  const z: string[] = [];
  z.push(`# Beschwerde-Radar: ${f.make} ${f.model} ${f.modelYear}`, '');
  z.push('Honberg Motors, HMI-Entwicklung. Grundlage sind öffentliche Beschwerden der US-Behörde NHTSA, die hier stellvertretend für interne Kundentickets stehen.', '');
  z.push(`- Erstellt: ${datumDe(p.erstellt)}`);
  z.push(`- Daten: ${p.quelle.art === 'live' ? 'frisch bei der NHTSA abgerufen am' : 'Zwischengespeicherte Daten vom'} ${datumDe(p.quelle.abgerufenAm)}`);
  z.push(`- Beschwerden geprüft: ${p.zusammenfassung.beschwerden}, davon Bedienprobleme laut KI: ${p.zusammenfassung.bedienprobleme}`);
  z.push(`- Bündel: ${p.zusammenfassung.buendel}, von der Ingenieurin bestätigt: ${p.zusammenfassung.bestaetigt}, verworfen: ${p.zusammenfassung.verworfen}, Kategorie geändert: ${p.zusammenfassung.kategorieGeaendert}`, '');
  if (bestaetigt.length === 0) z.push('Es wurde kein Bündel bestätigt.', '');
  bestaetigt.forEach((b, i) => {
    z.push(`## ${i + 1}. ${b.label}`, '');
    z.push(`- Kategorie: ${b.kategorie}${b.kategorieGeaendert ? ` (von der Ingenieurin geändert, die KI schlug „${b.urspruenglicheKategorie}“ vor)` : ''}`);
    z.push(`- Beschwerden: ${b.anzahl}, davon mit Unfall oder Verletzten laut NHTSA: ${b.mitUnfall}`, '');
    for (const x of b.beschwerden) z.push(`- NHTSA ${x.odiNumber} (${x.eingegangen}): ${x.kurzfassung}${x.unfall || x.verletzte || x.tote ? ' [Unfall oder Verletzte]' : ''}`);
    z.push('');
  });
  z.push('Die Einordnung stammt von einer KI und wurde bündelweise von einem Menschen freigegeben.');
  return z.join('\n');
}

export function erstelleProtokoll(a: {
  runId: string;
  modell: string;
  fahrzeug: Fahrzeug;
  quelle: Quelle;
  einordnungen: Einordnung[];
  buendel: EntschiedenesBuendel[];
  jetzt: string;
}): Protokoll {
  const basis = {
    runId: a.runId,
    erstellt: a.jetzt,
    modell: a.modell,
    fahrzeug: a.fahrzeug,
    quelle: a.quelle,
    einordnungen: a.einordnungen,
    buendel: a.buendel,
    zusammenfassung: {
      beschwerden: a.einordnungen.length,
      bedienprobleme: a.einordnungen.filter((e) => e.bedienproblem).length,
      buendel: a.buendel.length,
      bestaetigt: a.buendel.filter((b) => b.entscheidung === 'bestaetigt').length,
      verworfen: a.buendel.filter((b) => b.entscheidung === 'verworfen').length,
      kategorieGeaendert: a.buendel.filter((b) => b.kategorieGeaendert).length,
    },
  };
  return { ...basis, bericht: erstelleBericht(basis) };
}
