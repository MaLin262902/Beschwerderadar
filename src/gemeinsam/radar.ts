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

/**
 * Fahrzeuge zur Auswahl im Dashboard. Das erste ist die Voreinstellung: Beim Tesla Model 3 2023 stehen unter den neuesten 50 Beschwerden viele zu
 * Assistenzsystemen und Warnungen, die sich zu echten Bündeln zusammenfassen lassen (Probelauf: 26 Bedienprobleme, 12 Bündel). Beim Mach-E 2022
 * waren es 10 Bedienprobleme in 10 verschiedenen Bündeln.
 */
export const FAHRZEUGE: Fahrzeug[] = [
  { make: 'Tesla', model: 'Model 3', modelYear: 2023 },
  { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 },
  { make: 'Volkswagen', model: 'ID.4', modelYear: 2022 },
  { make: 'Hyundai', model: 'Ioniq 5', modelYear: 2023 },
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
 * Prüft die Antwort der KI für ein Paket. Alles, was nicht eindeutig ist, ist ein Fehler: doppelte Beschwerden, unbekannte
 * Kategorien, ein Widerspruch zwischen „Bedienproblem“ und Kategorie, leere Texte. Fehlende Beschwerden sind kein Fehler dieser
 * Funktion, sondern werden in `fehlend` gemeldet, damit der Workflow sie gezielt noch einmal abfragen kann.
 */
export function pruefeEinordnungenTeil(paket: Beschwerde[], antwort: unknown): { fehler: string | null; einordnungen: Einordnung[]; fehlend: number[] } {
  const liste = (antwort as { einordnungen?: unknown })?.einordnungen;
  if (!Array.isArray(liste)) return { fehler: 'Die Liste "einordnungen" fehlt.', einordnungen: [], fehlend: [] };
  const probleme: string[] = [];
  const fehlend: number[] = [];
  const ergebnis: Einordnung[] = [];
  // Gemini bekommt nur die laufende Nummer im Paket (1 bis n) und nicht die lange NHTSA-Nummer: Beim Abschreiben langer Nummern
  // fehlen der KI gelegentlich Ziffern. Die NHTSA-Nummer ordnet dieser Code zu.
  paket.forEach((b, index) => {
    const nr = index + 1;
    const treffer = (liste as Record<string, unknown>[]).filter((e) => e && e.nr === nr);
    if (treffer.length === 0) {
      fehlend.push(b.odiNumber);
      return;
    }
    if (treffer.length > 1) {
      probleme.push(`Nr. ${nr} (NHTSA ${b.odiNumber}) kommt mehrfach vor`);
      return;
    }
    const e = treffer[0];
    const wo = `Nr. ${nr} (NHTSA ${b.odiNumber})`;
    if (typeof e.bedienproblem !== 'boolean') probleme.push(`${wo}: "bedienproblem" ist kein Ja/Nein`);
    else if (!KATEGORIEN.includes(e.kategorie as string)) probleme.push(`${wo}: Kategorie unbekannt`);
    else if (e.bedienproblem === (e.kategorie === KEIN_BEDIENPROBLEM)) probleme.push(`${wo}: Bedienproblem und Kategorie widersprechen sich`);
    else if (![e.label, e.kurzfassung, e.begruendung].every(istText)) probleme.push(`${wo}: Label, Kurzfassung oder Begründung fehlt`);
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
  });
  if ((liste as Record<string, unknown>[]).some((e) => !e || !Number.isInteger(e.nr) || (e.nr as number) < 1 || (e.nr as number) > paket.length)) {
    probleme.push(`Die KI hat einen Eintrag mit einer Nummer außerhalb von 1 bis ${paket.length} geliefert`);
  }
  return { fehler: probleme.length ? probleme.slice(0, 4).join('; ') + '.' : null, einordnungen: ergebnis, fehlend };
}

/** Streng: Auch fehlende Beschwerden sind ein Fehler. */
export function pruefeEinordnungen(paket: Beschwerde[], antwort: unknown): { ok: true; einordnungen: Einordnung[] } | { ok: false; fehler: string } {
  const t = pruefeEinordnungenTeil(paket, antwort);
  if (t.fehler) return { ok: false, fehler: t.fehler };
  if (t.fehlend.length > 0) return { ok: false, fehler: t.fehlend.map((n) => `Beschwerde ${n} fehlt`).slice(0, 4).join('; ') + '.' };
  return { ok: true, einordnungen: t.einordnungen };
}

/** Vergleichsschlüssel für Labels: Groß-/Kleinschreibung, Satzzeichen und Mehrfach-Leerzeichen spielen keine Rolle. */
export function labelSchluessel(label: string): string {
  return label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export interface Gruppe {
  label: string;
  odiNummern: number[];
}

/**
 * Prüft die Gruppierung der KI: Jede Beschwerde mit Bedienproblem steht in genau einer Gruppe, keine unbekannte, kein leeres Label.
 * Was nicht eindeutig ist, ist ein Fehler. Eine Gruppe, die Beschwerden verschiedener Kategorien mischt, wird nicht abgelehnt:
 * Die Kategorie jeder Beschwerde steht aus der Einordnung fest, `bildeBuendel` teilt die Gruppe dann nach Kategorie.
 */
export function pruefeGruppen(bedienprobleme: Einordnung[], antwort: unknown): { ok: true; gruppen: Gruppe[] } | { ok: false; fehler: string } {
  const liste = (antwort as { gruppen?: unknown })?.gruppen;
  if (!Array.isArray(liste)) return { ok: false, fehler: 'Die Liste "gruppen" fehlt.' };
  const erwartet = new Set(bedienprobleme.map((e) => e.odiNumber));
  const gesehen = new Set<number>();
  const probleme: string[] = [];
  const gruppen: Gruppe[] = [];
  for (const g of liste as Record<string, unknown>[]) {
    if (!g || !istText(g.label) || !Array.isArray(g.odiNummern) || g.odiNummern.length === 0) {
      probleme.push('Eine Gruppe hat kein Label oder keine Beschwerden');
      continue;
    }
    for (const n of g.odiNummern as unknown[]) {
      if (typeof n !== 'number' || !erwartet.has(n)) probleme.push(`Unbekannte Beschwerde ${String(n)} in einer Gruppe`);
      else if (gesehen.has(n)) probleme.push(`Beschwerde ${n} steht in mehreren Gruppen`);
      else gesehen.add(n);
    }
    gruppen.push({ label: (g.label as string).trim(), odiNummern: (g.odiNummern as number[]).filter((n) => erwartet.has(n)) });
  }
  for (const n of erwartet) if (!gesehen.has(n)) probleme.push(`Beschwerde ${n} fehlt in der Gruppierung`);
  if (probleme.length > 0) return { ok: false, fehler: probleme.slice(0, 4).join('; ') + '.' };
  return { ok: true, gruppen };
}

/**
 * Fasst Bedienprobleme zu Bündeln zusammen: gleiche Kategorie und gleiches Label. Ohne `gruppen` gilt das Label der Einordnung,
 * mit `gruppen` die Gruppierung der KI (ähnliche Probleme unter einem gemeinsamen Label). Sortiert nach Anzahl, dann nach
 * Beschwerden mit Unfall. Beschwerden ohne Einordnung oder ohne Bedienproblem kommen nicht in ein Bündel.
 */
export function bildeBuendel(beschwerden: Beschwerde[], einordnungen: Einordnung[], gruppen?: Gruppe[]): Buendel[] {
  const nachNummer = new Map(einordnungen.map((e) => [e.odiNumber, e]));
  const gruppeVon = new Map<number, string>();
  for (const g of gruppen ?? []) for (const n of g.odiNummern) gruppeVon.set(n, g.label);
  type Eintrag = { kategorie: string; labels: Map<string, number>; eintraege: Buendel['beschwerden'] };
  const sammlung = new Map<string, Eintrag>();
  for (const b of beschwerden) {
    const e = nachNummer.get(b.odiNumber);
    if (!e || !e.bedienproblem) continue;
    const label = gruppeVon.get(b.odiNumber) ?? e.label;
    const schluessel = e.kategorie + '|' + labelSchluessel(label);
    const g: Eintrag = sammlung.get(schluessel) ?? { kategorie: e.kategorie, labels: new Map(), eintraege: [] };
    g.labels.set(label, (g.labels.get(label) ?? 0) + 1);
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
    sammlung.set(schluessel, g);
  }
  const buendel = [...sammlung.values()].map((g) => ({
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
const tagDe = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });

/** Maskiert Text für HTML. Beschwerden und KI-Texte sind fremde Eingaben. */
export const esc = (x: unknown): string =>
  String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const BERICHT_CSS = `
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; font: 14px/1.5 Arial, Helvetica, sans-serif; color: #1c2430; background: #fff; }
  .seite { max-width: 820px; margin: 0 auto; }
  .kopf { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #1f4e79; padding-bottom: 10px; margin-bottom: 18px; }
  .firma { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #5a6675; }
  h1 { margin: 2px 0 0; font-size: 24px; color: #1f4e79; }
  .datum { font-size: 12px; color: #5a6675; text-align: right; }
  h2 { font-size: 16px; color: #1f4e79; margin: 24px 0 8px; border-bottom: 1px solid #cfd6df; padding-bottom: 4px; }
  h3 { font-size: 14px; margin: 0; }
  p { margin: 6px 0; }
  .hinweis { padding: 8px 12px; border-left: 4px solid #b26a00; background: #fff4e0; margin: 10px 0; }
  .kennzahlen { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 12px 0; }
  .kennzahl { border: 1px solid #cfd6df; border-radius: 6px; padding: 8px 12px; }
  .kennzahl strong { display: block; font-size: 22px; color: #1f4e79; }
  .kennzahl span { font-size: 12px; color: #5a6675; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 13px; }
  th, td { border: 1px solid #cfd6df; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #eef2f7; font-weight: 700; }
  td.zahl, th.zahl { text-align: right; white-space: nowrap; }
  .buendel { margin: 14px 0; padding: 10px 14px; border: 1px solid #cfd6df; border-radius: 6px; break-inside: avoid; }
  .buendel header { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
  .meta { font-size: 12px; color: #5a6675; margin: 2px 0 6px; }
  .unfall { color: #a61b1b; font-weight: 700; }
  .geaendert { color: #b26a00; font-weight: 700; }
  ul { margin: 6px 0 0; padding-left: 18px; }
  li { margin: 3px 0; }
  .nummer { color: #5a6675; white-space: nowrap; }
  .fuss { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cfd6df; font-size: 12px; color: #5a6675; }
`;

/** Bericht als eigenständiges HTML-Dokument (druckbar, als PDF speicherbar). Nur bestätigte Bündel, mit der vom Menschen festgelegten Kategorie. */
export function erstelleBericht(p: Omit<Protokoll, 'bericht'>): string {
  const f = p.fahrzeug;
  const z = p.zusammenfassung;
  const bestaetigt = p.buendel.filter((b) => b.entscheidung === 'bestaetigt');
  const cache = p.quelle.art === 'cache';
  const kennzahl = (wert: number, text: string) => `<div class="kennzahl"><strong>${wert}</strong><span>${esc(text)}</span></div>`;

  const tabelle = bestaetigt.length
    ? `<table><thead><tr><th>Nr.</th><th>Problem</th><th>Kategorie</th><th class="zahl">Beschwerden</th><th class="zahl">mit Unfall oder Verletzten</th></tr></thead><tbody>${bestaetigt
        .map(
          (b, i) =>
            `<tr><td>${i + 1}</td><td>${esc(b.label)}</td><td>${esc(b.kategorie)}${b.kategorieGeaendert ? ' <span class="geaendert">(geändert)</span>' : ''}</td><td class="zahl">${b.anzahl}</td><td class="zahl">${b.mitUnfall}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p>Es wurde kein Bündel bestätigt.</p>';

  const details = bestaetigt
    .map(
      (b, i) => `<section class="buendel">
  <header><h3>${i + 1}. ${esc(b.label)}</h3><span class="${b.mitUnfall > 0 ? 'unfall' : 'meta'}">${b.anzahl} ${b.anzahl === 1 ? 'Beschwerde' : 'Beschwerden'}${b.mitUnfall > 0 ? `, davon ${b.mitUnfall} mit Unfall oder Verletzten` : ''}</span></header>
  <p class="meta">Kategorie: ${esc(b.kategorie)}${b.kategorieGeaendert ? ` <span class="geaendert">(von der Ingenieurin geändert, die KI schlug „${esc(b.urspruenglicheKategorie)}“ vor)</span>` : ''}</p>
  <ul>${b.beschwerden
    .map((x) => `<li><span class="nummer">NHTSA ${x.odiNumber}</span> (${esc(tagDe(x.eingegangen))}): ${esc(x.kurzfassung)}${x.unfall || x.verletzte || x.tote ? ' <span class="unfall">Unfall oder Verletzte</span>' : ''}</li>`)
    .join('')}</ul>
</section>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Beschwerde-Radar ${esc(f.make)} ${esc(f.model)} ${f.modelYear}</title><style>${BERICHT_CSS}</style></head>
<body><div class="seite">
<div class="kopf"><div><div class="firma">Honberg Motors · HMI-Entwicklung</div><h1>Beschwerde-Radar: ${esc(f.make)} ${esc(f.model)} ${f.modelYear}</h1></div><div class="datum">Erstellt am ${esc(datumDe(p.erstellt))}<br>Lauf ${esc(p.runId)}</div></div>
<p>Auswertung von Fahrerbeschwerden zur Bedienung. Grundlage sind öffentliche Beschwerden der US-Behörde NHTSA, die hier stellvertretend für interne Kundentickets stehen.</p>
${cache ? `<div class="hinweis"><strong>Zwischengespeicherte Daten vom ${esc(datumDe(p.quelle.abgerufenAm))}.</strong> Die NHTSA war beim Abruf nicht erreichbar.</div>` : `<p class="meta">Daten frisch bei der NHTSA abgerufen am ${esc(datumDe(p.quelle.abgerufenAm))}.</p>`}
<div class="kennzahlen">${kennzahl(z.beschwerden, 'Beschwerden geprüft')}${kennzahl(z.bedienprobleme, 'Bedienprobleme laut KI')}${kennzahl(z.buendel, 'Bündel gebildet')}${kennzahl(z.bestaetigt, 'Bündel bestätigt')}${kennzahl(z.verworfen, 'Bündel verworfen')}${kennzahl(z.kategorieGeaendert, 'Kategorien geändert')}</div>
<h2>Freigegebene Bündel</h2>
${tabelle}
${bestaetigt.length ? '<h2>Details je Bündel</h2>' : ''}
${details}
<div class="fuss">Die Einordnung stammt von einer KI (${esc(p.modell)}) und wurde bündelweise von einem Menschen freigegeben. Verworfene Bündel und die Einordnung jeder einzelnen Beschwerde stehen im Prüfprotokoll.</div>
</div></body></html>`;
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
