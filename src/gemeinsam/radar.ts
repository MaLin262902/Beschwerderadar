/**
 * Fachlogik von Honberg Insight: Beschwerden normalisieren, Antworten der KI prüfen, Probleme bilden, Bericht schreiben.
 * Diese Datei ist die einzige Quelle: Die Tests prüfen sie direkt, der Generator (scripts/baue-workflow.mjs) bettet sie
 * in die Code-Knoten von n8n ein, und die Skripte für den Messmodus benutzen sie ebenfalls. Deshalb nur reine Funktionen
 * ohne Importe außer Typen und dem Logo (der Generator fügt logo.ts davor ein).
 */
import { LOGO_BERICHT } from './logo.ts';
import type {
  Ausgeschlossen,
  Beschwerde,
  Buendel,
  Einordnung,
  Einstellungen,
  EntschiedenesBuendel,
  Entscheidung,
  Fahrzeug,
  Protokoll,
  Quelle,
  Rueckruf,
  RueckrufVorschlag,
  ZusammenfassungsSatz,
  Zuordnung,
} from './typen';

/** Eintrag der KI für Beschwerden, die nicht zum Cockpit und zur Bedienung gehören. Kein Problemfeld, sondern der Ausschluss. */
export const AUSSERHALB = 'Außerhalb unseres Bereichs';
/** Auswahlwert der KI, wenn sie ein eigenes Problemfeld vorschlägt. Der Name steht dann in `neuesFeld`. */
export const NEUES_FELD = 'Neues Problemfeld vorschlagen';
/** Sammelfeld, in dem überzählige Vorschläge der KI landen, damit höchstens zehn Problemfelder entstehen. */
export const SONSTIGES_KI = 'Sonstiges (von der KI zusammengefasst)';

export const MAX_PROBLEMFELDER = 10;
export const STANDARD_PROBLEMFELDER = [
  'Anzeige fällt aus oder ist unlesbar',
  'Warnung oder Meldung unklar oder fehlt',
  'Bedienung reagiert nicht (Touch, Tasten, Hebel)',
  'Assistenzsystem: Anzeige oder Verhalten unklar',
  'Sprachsteuerung und Infotainment',
  'Sonstiges Cockpit-Problem',
];

export const MIN_BESCHWERDEN = 10;
export const MAX_BESCHWERDEN = 1000;
export const ANZAHL_STANDARD = 50;
/** Feste Mengenstufen im Dashboard. Dazu kommt eine freie Eingabe bis MAX_BESCHWERDEN. */
export const ANZAHL_STUFEN = [25, 50, 100, 250, 500, 1000];
export const PAKETGROESSE = 10;
/** Wie viele Probleme pro KI-Aufruf zusammengefasst werden. */
export const BUENDEL_CHUNK = 4;

/**
 * Fahrzeuge zur Auswahl im Dashboard. Das erste ist die Voreinstellung: Beim Tesla Model 3 2023 stehen unter den neuesten 50 Beschwerden viele zu
 * Assistenzsystemen und Warnungen, die sich zu echten Problemen zusammenfassen lassen.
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

export const istFahrzeugErlaubt = (f: Fahrzeug): boolean =>
  FAHRZEUGE.some((x) => x.make === f.make && x.model === f.model && x.modelYear === f.modelYear);

/** „MM/TT/JJJJ“ der NHTSA in ISO. Gibt null zurück, wenn das Datum nicht lesbar ist. */
export function datumIso(nhtsa: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(nhtsa ?? ''));
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
}

const istText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;

/** Vergleichsschlüssel für Labels: Groß-/Kleinschreibung, Satzzeichen und Mehrfach-Leerzeichen spielen keine Rolle. */
export function labelSchluessel(label: string): string {
  return label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Prüft die Liste der Problemfelder: höchstens zehn, eindeutig, sinnvolle Länge, keine reservierten Namen. */
export function pruefeProblemfelder(x: unknown): { ok: true; problemfelder: string[] } | { ok: false; fehler: string } {
  if (!Array.isArray(x) || x.length === 0) return { ok: false, fehler: 'Mindestens ein Problemfeld ist nötig.' };
  if (x.length > MAX_PROBLEMFELDER) return { ok: false, fehler: `Höchstens ${MAX_PROBLEMFELDER} Problemfelder sind möglich.` };
  const gesehen = new Set<string>();
  const liste: string[] = [];
  for (const f of x) {
    if (typeof f !== 'string') return { ok: false, fehler: 'Ein Problemfeld ist kein Text.' };
    const name = f.replace(/\s+/g, ' ').trim();
    if (name.length < 3 || name.length > 60) return { ok: false, fehler: `Ein Problemfeld braucht 3 bis 60 Zeichen: "${name.slice(0, 30)}".` };
    const s = labelSchluessel(name);
    if (s === labelSchluessel(AUSSERHALB) || s === labelSchluessel(NEUES_FELD) || s === labelSchluessel(SONSTIGES_KI)) return { ok: false, fehler: `"${name}" ist ein reservierter Name.` };
    if (gesehen.has(s)) return { ok: false, fehler: `"${name}" kommt doppelt vor.` };
    gesehen.add(s);
    liste.push(name);
  }
  return { ok: true, problemfelder: liste };
}

/** Prüft die Einstellungen eines Laufs. Fehlende Angaben nehmen den Standard. */
export function pruefeEinstellungen(x: unknown): { ok: true; einstellungen: Einstellungen } | { ok: false; fehler: string } {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const anzahl = o.anzahl === undefined ? ANZAHL_STANDARD : o.anzahl;
  if (typeof anzahl !== 'number' || !Number.isInteger(anzahl) || anzahl < MIN_BESCHWERDEN || anzahl > MAX_BESCHWERDEN) {
    return { ok: false, fehler: `Die Menge muss eine ganze Zahl von ${MIN_BESCHWERDEN} bis ${MAX_BESCHWERDEN} sein.` };
  }
  const felder = pruefeProblemfelder(o.problemfelder === undefined ? STANDARD_PROBLEMFELDER : o.problemfelder);
  if (!felder.ok) return felder;
  const tag = (x: unknown): string | null | undefined => {
    if (x === undefined || x === null || x === '') return undefined;
    if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x) || Number.isNaN(Date.parse(x))) return null;
    return x;
  };
  const von = tag(o.von);
  const bis = tag(o.bis);
  if (von === null || bis === null) return { ok: false, fehler: 'Der Zeitraum braucht Tage in der Form JJJJ-MM-TT.' };
  if (von && bis && von > bis) return { ok: false, fehler: 'Der Zeitraum beginnt nach seinem Ende.' };
  return { ok: true, einstellungen: { anzahl, problemfelder: felder.problemfelder, ...(von ? { von } : {}), ...(bis ? { bis } : {}) } };
}

/** Grobe Schätzung vor dem Start: KI-Aufrufe und Dauer. Gemini braucht je Aufruf etwa 5 bis 10 Sekunden. */
export function schaetzeAufwand(anzahl: number): { pakete: number; aufrufe: number; sekunden: number } {
  const pakete = Math.ceil(anzahl / PAKETGROESSE);
  // Im Probelauf ergaben 50 Beschwerden 25 Probleme; bei größeren Mengen wiederholen sich Probleme öfter, deshalb ein Problem je 2,5 Beschwerden.
  const buendel = Math.max(1, Math.round(anzahl * 0.4));
  const aufrufe = pakete + 1 + Math.ceil(buendel / BUENDEL_CHUNK);
  return { pakete, aufrufe, sekunden: aufrufe * (5 + pauseSekunden(aufrufe)) };
}

/**
 * Kostenlose Stufe von Gemini für gemini-3.5-flash-lite (AI Studio, Ratenbegrenzung, Stand 14.11.2026): 15 Aufrufe pro Minute, 500 pro Tag,
 * geteilt von allen, die denselben Schlüssel nutzen. Die Zahlen können sich ändern.
 */
export const GEMINI_AUFRUFE_PRO_MINUTE = 15;
export const GEMINI_AUFRUFE_PRO_TAG = 500;
/** Ab so vielen Aufrufen je Lauf wartet der Workflow zwischen den Aufrufen, damit die Minutengrenze nicht reißt. */
export const PAUSE_AB_AUFRUFEN = 12;
export const PAUSE_SEKUNDEN = 3;

/** Pause vor jedem Gemini-Aufruf eines Laufs mit so vielen Aufrufen (0 bei kleinen Läufen). */
export const pauseSekunden = (aufrufe: number): number => (aufrufe > PAUSE_AB_AUFRUFEN ? PAUSE_SEKUNDEN : 0);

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

/** Beschwerden, die im Zeitraum eingegangen sind (Grenzen einschließlich, jeweils optional). */
export function filtereZeitraum(beschwerden: Beschwerde[], von?: string, bis?: string): Beschwerde[] {
  return beschwerden.filter((b) => (!von || b.eingegangen >= von) && (!bis || b.eingegangen <= bis));
}

/** Der Tag vor `monate` Monaten als ISO-Datum (zum Beispiel für „letzte 6 Monate“). */
export function monateZurueck(heute: Date, monate: number): string {
  const d = new Date(Date.UTC(heute.getFullYear(), heute.getMonth() - monate, heute.getDate()));
  return d.toISOString().slice(0, 10);
}

export const ZEITRAUM_MONATE = [3, 6, 12, 24];

/** Wie viele Beschwerden die NHTSA zu einem Fahrzeug führt, insgesamt und in den letzten Monaten. */
export function zeitraumUebersicht(beschwerden: Beschwerde[], heute: Date) {
  const tage = beschwerden.map((b) => b.eingegangen).sort();
  return {
    gesamt: beschwerden.length,
    aeltestes: tage[0] ?? null,
    neuestes: tage[tage.length - 1] ?? null,
    /** Alle Eingangstage, aufsteigend: daraus lässt sich die Zahl für jeden Zeitraum bestimmen. */
    tage,
    letzte: ZEITRAUM_MONATE.map((monate) => ({ monate, anzahl: filtereZeitraum(beschwerden, monateZurueck(heute, monate)).length })),
  };
}

/** Offizielle Rückruf-Seite der NHTSA zu einer Kampagnennummer (die ersten sechs Zeichen, zum Beispiel 22V844). */
export const rueckrufUrl = (kampagne: string): string => `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(kampagne.slice(0, 6))}`;

/** „TT/MM/JJJJ“ der Rückruf-Schnittstelle in ISO. */
function rueckrufDatumIso(x: unknown): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(x ?? ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/** Wandelt die Antwort von recallsByVehicle in Rückrufe um, neueste zuerst. */
export function normalisiereRueckrufe(rohe: unknown): Rueckruf[] {
  if (!Array.isArray(rohe)) return [];
  const liste: Rueckruf[] = [];
  for (const r of rohe as Record<string, unknown>[]) {
    const kampagne = typeof r?.NHTSACampaignNumber === 'string' ? r.NHTSACampaignNumber.trim() : '';
    const zusammenfassung = typeof r?.Summary === 'string' ? r.Summary.replace(/\s+/g, ' ').trim() : '';
    if (!kampagne || !zusammenfassung) continue;
    liste.push({
      kampagne,
      datum: rueckrufDatumIso(r.ReportReceivedDate),
      komponente: typeof r.Component === 'string' ? r.Component : '',
      zusammenfassung,
      folge: typeof r.Consequence === 'string' ? r.Consequence.replace(/\s+/g, ' ').trim() : '',
      betroffeneFahrzeuge: typeof r.PotentialNumberofUnitsAffected === 'number' ? r.PotentialNumberofUnitsAffected : null,
      url: rueckrufUrl(kampagne),
    });
  }
  return liste.sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0));
}

/** Die neuesten `n` Beschwerden nach Eingangsdatum, bei gleichem Datum die mit der höheren Nummer zuerst. */
export function neuesteBeschwerden(beschwerden: Beschwerde[], n = ANZAHL_STANDARD): Beschwerde[] {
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

/** Auswahlwerte, die die KI für „kategorie“ nutzen darf: die Problemfelder, ein Vorschlag (solange Platz ist) und der Ausschluss. */
export function kategorieAuswahl(felder: string[]): string[] {
  return [...felder, ...(felder.length < MAX_PROBLEMFELDER ? [NEUES_FELD] : []), AUSSERHALB];
}

/**
 * Prüft die Antwort der KI für ein Paket. Alles, was nicht eindeutig ist, ist ein Fehler: doppelte Beschwerden, unbekannte
 * Problemfelder, ein Widerspruch zwischen „bedienproblem“ und Feld, ein Vorschlag ohne Namen, leere Texte. Fehlende Beschwerden sind kein
 * Fehler dieser Funktion, sondern werden in `fehlend` gemeldet, damit der Workflow sie gezielt noch einmal abfragen kann.
 */
export function pruefeEinordnungenTeil(
  paket: Beschwerde[],
  antwort: unknown,
  felder: string[] = STANDARD_PROBLEMFELDER,
): { fehler: string | null; einordnungen: Einordnung[]; fehlend: number[] } {
  const liste = (antwort as { einordnungen?: unknown })?.einordnungen;
  if (!Array.isArray(liste)) return { fehler: 'Die Liste "einordnungen" fehlt.', einordnungen: [], fehlend: [] };
  const erlaubt = kategorieAuswahl(felder);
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
    const neu = e.kategorie === NEUES_FELD;
    if (typeof e.bedienproblem !== 'boolean') probleme.push(`${wo}: "bedienproblem" ist kein Ja/Nein`);
    else if (!erlaubt.includes(e.kategorie as string)) probleme.push(`${wo}: Problemfeld unbekannt`);
    else if (e.bedienproblem === (e.kategorie === AUSSERHALB)) probleme.push(`${wo}: Bedienproblem und Problemfeld widersprechen sich`);
    else if (neu && (!istText(e.neuesFeld) || (e.neuesFeld as string).trim().length < 3 || (e.neuesFeld as string).trim().length > 60)) probleme.push(`${wo}: Name des vorgeschlagenen Problemfelds fehlt`);
    else if (![e.label, e.kurzfassung, e.begruendung].every(istText)) probleme.push(`${wo}: Label, Kurzfassung oder Begründung fehlt`);
    else {
      let kategorie = e.kategorie as string;
      let vonKi = false;
      if (neu) {
        const name = (e.neuesFeld as string).replace(/\s+/g, ' ').trim();
        const vorhanden = felder.find((f) => labelSchluessel(f) === labelSchluessel(name));
        kategorie = vorhanden ?? name;
        vonKi = !vorhanden;
      }
      ergebnis.push({
        odiNumber: b.odiNumber,
        bedienproblem: e.bedienproblem as boolean,
        kategorie,
        ...(vonKi ? { vonKi: true } : {}),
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
export function pruefeEinordnungen(
  paket: Beschwerde[],
  antwort: unknown,
  felder: string[] = STANDARD_PROBLEMFELDER,
): { ok: true; einordnungen: Einordnung[] } | { ok: false; fehler: string } {
  const t = pruefeEinordnungenTeil(paket, antwort, felder);
  if (t.fehler) return { ok: false, fehler: t.fehler };
  if (t.fehlend.length > 0) return { ok: false, fehler: t.fehlend.map((n) => `Beschwerde ${n} fehlt`).slice(0, 4).join('; ') + '.' };
  return { ok: true, einordnungen: t.einordnungen };
}

/**
 * Begrenzt die Vorschläge der KI nach allen Paketen: Schreibvarianten desselben Namens werden eins, und es bleiben höchstens so viele
 * Vorschläge, dass mit den eigenen Problemfeldern insgesamt zehn nicht überschritten werden. Die seltensten Vorschläge gehen in das
 * Sammelfeld SONSTIGES_KI (das einen Platz belegt).
 */
export function begrenzeNeueFelder(einordnungen: Einordnung[], felder: string[]): Einordnung[] {
  const erste = new Map<string, string>();
  const zaehler = new Map<string, number>();
  for (const e of einordnungen) {
    if (!e.vonKi) continue;
    const s = labelSchluessel(e.kategorie);
    if (!erste.has(s)) erste.set(s, e.kategorie);
    zaehler.set(s, (zaehler.get(s) ?? 0) + 1);
  }
  const platz = MAX_PROBLEMFELDER - felder.length;
  const rangfolge = [...zaehler.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([s]) => s);
  const ueberzaehlig = rangfolge.length > platz;
  const behalten = new Set(rangfolge.slice(0, ueberzaehlig ? Math.max(0, platz - 1) : platz));
  return einordnungen.map((e) => {
    if (!e.vonKi) return e;
    const s = labelSchluessel(e.kategorie);
    if (behalten.has(s)) return { ...e, kategorie: erste.get(s) as string };
    return { ...e, kategorie: SONSTIGES_KI };
  });
}

export interface Gruppe {
  label: string;
  odiNummern: number[];
}

/**
 * Prüft die Gruppierung der KI: Jede Beschwerde im Zuständigkeitsbereich steht in genau einer Gruppe, keine unbekannte, kein leeres Label.
 * Was nicht eindeutig ist, ist ein Fehler. Eine Gruppe, die Beschwerden verschiedener Problemfelder mischt, wird nicht abgelehnt:
 * Das Problemfeld jeder Beschwerde steht aus der Einordnung fest, `bildeBuendel` teilt die Gruppe dann nach Problemfeld.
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

const alsBuendelBeschwerde = (b: Beschwerde, e: Einordnung): Buendel['beschwerden'][number] => ({
  odiNumber: b.odiNumber,
  eingegangen: b.eingegangen,
  kurzfassung: e.kurzfassung,
  begruendung: e.begruendung,
  original: b.text,
  unfall: b.unfall,
  verletzte: b.verletzte,
  tote: b.tote,
});

/**
 * Fasst Beschwerden im Zuständigkeitsbereich zu Problemen zusammen: gleiches Problemfeld und gleiches Label. Ohne `gruppen` gilt das Label der
 * Einordnung, mit `gruppen` die Gruppierung der KI (ähnliche Probleme unter einem gemeinsamen Label). Sortiert nach Anzahl, dann nach
 * Beschwerden mit Unfall. Haben zwei Probleme denselben Namen (in verschiedenen Problemfeldern), bekommen sie (1) und (2).
 */
export function bildeBuendel(beschwerden: Beschwerde[], einordnungen: Einordnung[], gruppen?: Gruppe[]): Buendel[] {
  const nachNummer = new Map(einordnungen.map((e) => [e.odiNumber, e]));
  const gruppeVon = new Map<number, string>();
  for (const g of gruppen ?? []) for (const n of g.odiNummern) gruppeVon.set(n, g.label);
  type Eintrag = { kategorie: string; vonKi: boolean; labels: Map<string, number>; eintraege: Buendel['beschwerden'] };
  const sammlung = new Map<string, Eintrag>();
  for (const b of beschwerden) {
    const e = nachNummer.get(b.odiNumber);
    if (!e || !e.bedienproblem) continue;
    const label = gruppeVon.get(b.odiNumber) ?? e.label;
    const schluessel = e.kategorie + '|' + labelSchluessel(label);
    const g: Eintrag = sammlung.get(schluessel) ?? { kategorie: e.kategorie, vonKi: e.vonKi === true, labels: new Map(), eintraege: [] };
    g.labels.set(label, (g.labels.get(label) ?? 0) + 1);
    g.eintraege.push(alsBuendelBeschwerde(b, e));
    sammlung.set(schluessel, g);
  }
  const buendel = [...sammlung.values()].map((g) => ({
    kategorie: g.kategorie,
    vonKi: g.vonKi,
    // Das häufigste Label, bei Gleichstand das zuerst vergebene
    label: [...g.labels.entries()].sort((a, b) => b[1] - a[1])[0][0],
    anzahl: g.eintraege.length,
    mitUnfall: g.eintraege.filter(hatUnfall).length,
    beschwerden: g.eintraege,
  }));
  buendel.sort((a, b) => b.anzahl - a.anzahl || b.mitUnfall - a.mitUnfall || a.label.localeCompare(b.label, 'de'));
  const haeufigkeit = new Map<string, number>();
  for (const b of buendel) haeufigkeit.set(labelSchluessel(b.label), (haeufigkeit.get(labelSchluessel(b.label)) ?? 0) + 1);
  const laufend = new Map<string, number>();
  return buendel.map((b, i) => {
    const s = labelSchluessel(b.label);
    const n = (laufend.get(s) ?? 0) + 1;
    laufend.set(s, n);
    return { id: `buendel-${i + 1}`, ...b, label: (haeufigkeit.get(s) ?? 1) > 1 ? `${b.label} (${n})` : b.label };
  });
}

/** Beschwerden, die die KI nicht im Zuständigkeitsbereich sieht. Sie bleiben sichtbar und lassen sich vom Nutzer zuordnen. */
export function bildeAusgeschlossene(beschwerden: Beschwerde[], einordnungen: Einordnung[]): Ausgeschlossen[] {
  const nachNummer = new Map(einordnungen.map((e) => [e.odiNumber, e]));
  const liste: Ausgeschlossen[] = [];
  for (const b of beschwerden) {
    const e = nachNummer.get(b.odiNumber);
    if (!e || e.bedienproblem) continue;
    liste.push({
      odiNumber: b.odiNumber,
      eingegangen: b.eingegangen,
      label: e.label,
      kurzfassung: e.kurzfassung,
      begruendung: e.begruendung,
      original: b.text,
      unfall: b.unfall,
      verletzte: b.verletzte,
      tote: b.tote,
    });
  }
  return liste;
}

/** Bei sehr großen Problemen sieht die KI nur die neuesten Beschwerden; Quellen und Prüfung beziehen sich auf genau diese Sicht. */
export const AUFBEREITUNG_MAX = 60;
export const RUECKRUFE_IM_PROMPT = 40;
export const aufbereitungsSicht = (b: Buendel): Buendel => (b.beschwerden.length > AUFBEREITUNG_MAX ? { ...b, beschwerden: b.beschwerden.slice(0, AUFBEREITUNG_MAX) } : b);

export const SAETZE_MAX = 4;
export const saetzeMin = (anzahlBeschwerden: number) => Math.min(3, anzahlBeschwerden);

/**
 * Prüft die Aufbereitung für einen Block von Problemen: je Problem eine Zusammenfassung aus drei bis vier Sätzen, jeder Satz mit Quellen,
 * dazu mögliche Rückrufe. Quellen sind laufende Nummern der Beschwerden im Problem (1 bis n) und werden hier in NHTSA-Nummern übersetzt. Der
 * Code prüft nur die Form und dass jede Quelle zum Problem gehört, nicht ob der Satz inhaltlich stimmt. Vorgeschlagene Rückrufe, die nicht in
 * der abgerufenen Liste stehen, werden verworfen und gezählt.
 */
export function pruefeAufbereitungTeil(
  block: Buendel[],
  rueckrufe: Rueckruf[],
  antwort: unknown,
): { fehler: string | null; ergebnisse: { buendelId: string; zusammenfassung: ZusammenfassungsSatz[]; rueckrufe: RueckrufVorschlag[] }[]; fehlend: string[]; verworfeneVorschlaege: number } {
  const liste = (antwort as { buendel?: unknown })?.buendel;
  if (!Array.isArray(liste)) return { fehler: 'Die Liste "buendel" fehlt.', ergebnisse: [], fehlend: [], verworfeneVorschlaege: 0 };
  const probleme: string[] = [];
  const fehlend: string[] = [];
  const ergebnisse: { buendelId: string; zusammenfassung: ZusammenfassungsSatz[]; rueckrufe: RueckrufVorschlag[] }[] = [];
  let verworfen = 0;
  block.forEach((b, index) => {
    const nr = index + 1;
    const treffer = (liste as Record<string, unknown>[]).filter((e) => e && e.nr === nr);
    if (treffer.length === 0) {
      fehlend.push(b.id);
      return;
    }
    if (treffer.length > 1) {
      probleme.push(`Problem ${nr} kommt mehrfach vor`);
      return;
    }
    const e = treffer[0];
    const k = b.beschwerden.length;
    const saetze = e.saetze;
    if (!Array.isArray(saetze) || saetze.length < saetzeMin(k) || saetze.length > SAETZE_MAX) {
      probleme.push(`Problem ${nr}: Es braucht ${saetzeMin(k)} bis ${SAETZE_MAX} Sätze`);
      return;
    }
    const gepruefte: ZusammenfassungsSatz[] = [];
    for (const s of saetze as Record<string, unknown>[]) {
      const quellen = s?.quellen;
      if (!s || !istText(s.text) || (s.text as string).length > 400 || !Array.isArray(quellen) || quellen.length === 0) {
        probleme.push(`Problem ${nr}: Ein Satz ist leer, zu lang oder ohne Quellen`);
        return;
      }
      if (!quellen.every((q) => Number.isInteger(q) && (q as number) >= 1 && (q as number) <= k)) {
        probleme.push(`Problem ${nr}: Eine Quelle gehört nicht zum Problem`);
        return;
      }
      const nummern = [...new Set(quellen as number[])].sort((x, y) => x - y).map((q) => b.beschwerden[q - 1].odiNumber);
      gepruefte.push({ text: (s.text as string).trim(), quellen: nummern });
    }
    const vorschlaege: RueckrufVorschlag[] = [];
    const roh = Array.isArray(e.rueckrufe) ? (e.rueckrufe as Record<string, unknown>[]) : [];
    for (const r of roh) {
      const rr = r && Number.isInteger(r.nr) ? rueckrufe[(r.nr as number) - 1] : undefined;
      if (!rr || !istText(r?.grund) || vorschlaege.some((v) => v.kampagne === rr.kampagne)) {
        verworfen++;
        continue;
      }
      vorschlaege.push({ kampagne: rr.kampagne, grund: (r.grund as string).trim().slice(0, 300) });
    }
    ergebnisse.push({ buendelId: b.id, zusammenfassung: gepruefte, rueckrufe: vorschlaege.slice(0, 2) });
  });
  return { fehler: probleme.length ? probleme.slice(0, 4).join('; ') + '.' : null, ergebnisse, fehlend, verworfeneVorschlaege: verworfen };
}

/** Problemfelder, die in der Freigabe wählbar sind: die eigenen und die von der KI vorgeschlagenen, die in Problemen vorkommen. */
export function erlaubteKategorien(buendel: Buendel[], felder: string[]): string[] {
  const liste = [...felder];
  for (const b of buendel) if (!liste.includes(b.kategorie)) liste.push(b.kategorie);
  return liste;
}

/**
 * Das Problemfeld, das der Nutzer bei der Freigabe gewählt hat: ein vorhandenes oder ein neu angelegtes mit gültigem Namen.
 * Schreibweisen eines vorhandenen Felds werden auf dieses zurückgeführt. Null, wenn der Name nicht brauchbar ist.
 */
export function gewaehltesFeld(name: unknown, erlaubt: string[]): string | null {
  const p = pruefeProblemfelder([name]);
  if (!p.ok) return null;
  const neu = p.problemfelder[0];
  return erlaubt.find((f) => labelSchluessel(f) === labelSchluessel(neu)) ?? neu;
}

/** Prüft die Entscheidungen des Nutzers: jedes Problem genau einmal, gültiges Problemfeld bei Änderung. */
export function pruefeEntscheidungen(
  buendel: Buendel[],
  entscheidungen: unknown,
  felder: string[] = STANDARD_PROBLEMFELDER,
): { ok: true; entscheidungen: Entscheidung[] } | { ok: false; fehler: string } {
  if (!Array.isArray(entscheidungen)) return { ok: false, fehler: 'entscheidungen fehlt' };
  const erlaubt = erlaubteKategorien(buendel, felder);
  const liste: Entscheidung[] = [];
  for (const e of entscheidungen as Record<string, unknown>[]) {
    if (!e || typeof e.buendelId !== 'string' || (e.entscheidung !== 'bestaetigt' && e.entscheidung !== 'verworfen')) {
      return { ok: false, fehler: `Ungültige Entscheidung: ${JSON.stringify(e)}` };
    }
    let kategorie: string | null = null;
    if (e.kategorie !== undefined) {
      kategorie = gewaehltesFeld(e.kategorie, erlaubt);
      if (!kategorie) return { ok: false, fehler: `Ungültiges Problemfeld: ${JSON.stringify(e.kategorie)}` };
      if (!erlaubt.includes(kategorie)) erlaubt.push(kategorie);
    }
    liste.push({ buendelId: e.buendelId, entscheidung: e.entscheidung, ...(kategorie ? { kategorie } : {}) });
  }
  const ids = new Set(buendel.map((b) => b.id));
  const gesehen = new Set<string>();
  for (const e of liste) {
    if (!ids.has(e.buendelId)) return { ok: false, fehler: `Unbekanntes Problem: ${e.buendelId}` };
    if (gesehen.has(e.buendelId)) return { ok: false, fehler: 'Ein Problem wurde mehrfach entschieden' };
    gesehen.add(e.buendelId);
  }
  const offen = [...ids].filter((id) => !gesehen.has(id));
  if (offen.length > 0) return { ok: false, fehler: `Noch nicht entschieden: ${offen.join(', ')}` };
  return { ok: true, entscheidungen: liste };
}

/**
 * Prüft die Zuordnung ausgeschlossener Beschwerden: jede höchstens einmal, nur bekannte, Ziel ist ein bestätigtes Problem oder ein neues Problem
 * mit Namen und gültigem Problemfeld.
 */
export function pruefeZuordnungen(
  buendel: Buendel[],
  ausgeschlossen: Ausgeschlossen[],
  entscheidungen: Entscheidung[],
  felder: string[],
  zuordnungen: unknown,
): { ok: true; zuordnungen: Zuordnung[] } | { ok: false; fehler: string } {
  if (zuordnungen === undefined || zuordnungen === null) return { ok: true, zuordnungen: [] };
  if (!Array.isArray(zuordnungen)) return { ok: false, fehler: 'zuordnungen ist keine Liste' };
  // Auch Problemfelder, die der Nutzer bei einer Entscheidung neu angelegt hat, stehen für neue Probleme zur Wahl.
  const erlaubt = erlaubteKategorien(buendel, felder);
  for (const e of entscheidungen) if (e.kategorie && !erlaubt.includes(e.kategorie)) erlaubt.push(e.kategorie);
  const bekannt = new Set(ausgeschlossen.map((a) => a.odiNumber));
  const gesehen = new Set<number>();
  const liste: Zuordnung[] = [];
  for (const z of zuordnungen as Record<string, unknown>[]) {
    if (!z || typeof z.odiNumber !== 'number' || !bekannt.has(z.odiNumber)) return { ok: false, fehler: `Unbekannte ausgeschlossene Beschwerde: ${JSON.stringify(z?.odiNumber)}` };
    if (gesehen.has(z.odiNumber)) return { ok: false, fehler: `Beschwerde ${z.odiNumber} ist mehrfach zugeordnet` };
    gesehen.add(z.odiNumber);
    const ziel = z.ziel as Record<string, unknown> | undefined;
    if (ziel && typeof ziel.buendelId === 'string') {
      const b = buendel.find((x) => x.id === ziel.buendelId);
      if (!b) return { ok: false, fehler: `Unbekanntes Zielproblem: ${ziel.buendelId}` };
      if (entscheidungen.find((e) => e.buendelId === b.id)?.entscheidung !== 'bestaetigt') {
        return { ok: false, fehler: `Beschwerde ${z.odiNumber} ist einem Problem zugeordnet, das nicht bestätigt wurde.` };
      }
      liste.push({ odiNumber: z.odiNumber, ziel: { buendelId: b.id } });
    } else if (ziel && typeof ziel.neu === 'object' && ziel.neu !== null) {
      const n = ziel.neu as Record<string, unknown>;
      const label = typeof n.label === 'string' ? n.label.replace(/\s+/g, ' ').trim() : '';
      if (label.length < 3 || label.length > 80) return { ok: false, fehler: 'Ein neues Problem braucht einen Namen mit 3 bis 80 Zeichen.' };
      const kategorie = gewaehltesFeld(n.kategorie, erlaubt);
      if (!kategorie) return { ok: false, fehler: `Ungültiges Problemfeld für das neue Problem "${label}".` };
      if (!erlaubt.includes(kategorie)) erlaubt.push(kategorie);
      liste.push({ odiNumber: z.odiNumber, ziel: { neu: { label, kategorie } } });
    } else {
      return { ok: false, fehler: `Beschwerde ${z.odiNumber} hat kein gültiges Ziel.` };
    }
  }
  return { ok: true, zuordnungen: liste };
}

/** Wendet die Entscheidungen an. Korrekturen (geändertes Problemfeld) werden festgehalten. */
export function entscheide(buendel: Buendel[], entscheidungen: Entscheidung[], jetzt: string): EntschiedenesBuendel[] {
  return buendel.map((b) => {
    const e = entscheidungen.find((x) => x.buendelId === b.id)!;
    const neu = e.entscheidung === 'bestaetigt' && e.kategorie && e.kategorie !== b.kategorie ? e.kategorie : b.kategorie;
    return { ...b, kategorie: neu, entscheidung: e.entscheidung, urspruenglicheKategorie: b.kategorie, kategorieGeaendert: neu !== b.kategorie, entschiedenAm: jetzt };
  });
}

/**
 * Wendet Entscheidungen und Zuordnungen an. Zugeordnete Beschwerden werden Teil des bestätigten Problems (und zählen im Bericht), neue
 * Probleme gelten als vom Nutzer bestätigt. Gibt zusätzlich die Beschwerden zurück, die außerhalb geblieben sind.
 */
export function wendeFreigabeAn(
  buendel: Buendel[],
  ausgeschlossen: Ausgeschlossen[],
  entscheidungen: Entscheidung[],
  zuordnungen: Zuordnung[],
  jetzt: string,
): { buendel: EntschiedenesBuendel[]; ausgeschlossen: Ausgeschlossen[] } {
  const entschieden = entscheide(buendel, entscheidungen, jetzt).map((b) => ({ ...b, beschwerden: [...b.beschwerden] }));
  const nachNummer = new Map(ausgeschlossen.map((a) => [a.odiNumber, a]));
  const neue = new Map<string, EntschiedenesBuendel>();
  const hinzu = (b: EntschiedenesBuendel, a: Ausgeschlossen) => {
    b.beschwerden.push({ odiNumber: a.odiNumber, eingegangen: a.eingegangen, kurzfassung: a.kurzfassung, begruendung: a.begruendung, original: a.original, unfall: a.unfall, verletzte: a.verletzte, tote: a.tote });
    b.anzahl = b.beschwerden.length;
    b.mitUnfall = b.beschwerden.filter(hatUnfall).length;
    b.manuellHinzu = [...(b.manuellHinzu ?? []), a.odiNumber];
  };
  for (const z of zuordnungen) {
    const a = nachNummer.get(z.odiNumber);
    if (!a) continue;
    if ('buendelId' in z.ziel) {
      const ziel = entschieden.find((b) => b.id === (z.ziel as { buendelId: string }).buendelId);
      if (ziel) hinzu(ziel, a);
    } else {
      const { label, kategorie } = z.ziel.neu;
      const schluessel = kategorie + '|' + labelSchluessel(label);
      let b = neue.get(schluessel);
      if (!b) {
        b = {
          id: `manuell-${neue.size + 1}`,
          kategorie,
          vonKi: false,
          label,
          anzahl: 0,
          mitUnfall: 0,
          beschwerden: [],
          manuell: true,
          manuellHinzu: [],
          entscheidung: 'bestaetigt',
          urspruenglicheKategorie: kategorie,
          kategorieGeaendert: false,
          entschiedenAm: jetzt,
        };
        neue.set(schluessel, b);
      }
      hinzu(b, a);
    }
  }
  const zugeordnet = new Set(zuordnungen.map((z) => z.odiNumber));
  return { buendel: [...entschieden, ...neue.values()], ausgeschlossen: ausgeschlossen.filter((a) => !zugeordnet.has(a.odiNumber)) };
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
  .logozeile { margin-bottom: 14px; }
  .logo { display: block; width: 160px; height: auto; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .kopf { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #1f4e79; padding-bottom: 10px; margin-bottom: 18px; }
  .firma { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #5a6675; }
  h1 { margin: 2px 0 0; font-size: 24px; color: #1f4e79; }
  .datum { font-size: 12px; color: #5a6675; text-align: right; }
  h2 { font-size: 16px; color: #1f4e79; margin: 24px 0 8px; border-bottom: 1px solid #cfd6df; padding-bottom: 4px; }
  h3 { font-size: 14px; margin: 0; }
  p { margin: 6px 0; }
  .hinweis { padding: 8px 12px; border-left: 4px solid #b26a00; background: #fff4e0; margin: 10px 0; }
  .kennzahlen { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 12px 0; }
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
  .quellen { font-size: 11px; color: #5a6675; }
  .rueckruf { margin-top: 8px; padding: 6px 10px; border-left: 4px solid #1f4e79; background: #eef2f7; font-size: 12px; }
  a { color: #1f4e79; }
  .fuss { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cfd6df; font-size: 12px; color: #5a6675; }
`;

const MAX_AUSSERHALB_IM_BERICHT = 40;

/** Bericht als eigenständiges HTML-Dokument (druckbar, als PDF speicherbar). Nur bestätigte Probleme, mit dem vom Nutzer festgelegten Problemfeld. */
export function erstelleBericht(p: Omit<Protokoll, 'bericht'>): string {
  const f = p.fahrzeug;
  const z = p.zusammenfassung;
  const bestaetigt = p.buendel.filter((b) => b.entscheidung === 'bestaetigt');
  const cache = p.quelle.art === 'cache';
  const rueckrufNachNr = new Map(p.rueckrufe.map((r) => [r.kampagne, r]));
  const kennzahl = (wert: number, text: string) => `<div class="kennzahl"><strong>${wert}</strong><span>${esc(text)}</span></div>`;
  const felderAusKi = new Set(p.buendel.filter((b) => b.vonKi).map((b) => b.kategorie));
  const feldName = (b: { kategorie: string }) => esc(b.kategorie) + (felderAusKi.has(b.kategorie) ? ' <span class="geaendert">(neu von der KI vorgeschlagen, bestätigt)</span>' : '');

  const tabelle = bestaetigt.length
    ? `<table><thead><tr><th>Nr.</th><th>Problem</th><th>Problemfeld</th><th class="zahl">Beschwerden</th><th class="zahl">mit Unfall oder Verletzten</th></tr></thead><tbody>${bestaetigt
        .map(
          (b, i) =>
            `<tr><td>${i + 1}</td><td>${esc(b.label)}</td><td>${feldName(b)}${b.kategorieGeaendert ? ' <span class="geaendert">(geändert)</span>' : ''}</td><td class="zahl">${b.anzahl}</td><td class="zahl">${b.mitUnfall}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p>Es wurde kein Problem bestätigt.</p>';

  const quellenText = (q: number[]) => `<span class="quellen">[${q.map((n) => `NHTSA ${n}`).join(', ')}]</span>`;
  const details = bestaetigt
    .map((b, i) => {
      const zusammenfassung = b.zusammenfassung?.length
        ? `<p>${b.zusammenfassung.map((s) => `${esc(s.text)} ${quellenText(s.quellen)}`).join(' ')}</p>`
        : '';
      const rueck = (b.rueckrufe ?? [])
        .map((v) => {
          const r = rueckrufNachNr.get(v.kampagne);
          return `<div class="rueckruf"><strong>Möglicher Rückruf (Vorschlag der KI, nicht geprüft):</strong> <a href="${esc(r?.url ?? rueckrufUrl(v.kampagne))}">${esc(v.kampagne)}</a>${r ? `, ${esc(r.komponente)}` : ''}. ${esc(v.grund)}</div>`;
        })
        .join('');
      const manuell = new Set(b.manuellHinzu ?? []);
      return `<section class="buendel">
  <header><h3>${i + 1}. ${esc(b.label)}</h3><span class="${b.mitUnfall > 0 ? 'unfall' : 'meta'}">${b.anzahl} ${b.anzahl === 1 ? 'Beschwerde' : 'Beschwerden'}${b.mitUnfall > 0 ? `, davon ${b.mitUnfall} mit Unfall oder Verletzten` : ''}</span></header>
  <p class="meta">Problemfeld: ${feldName(b)}${b.kategorieGeaendert ? ` <span class="geaendert">(vom Nutzer geändert, die KI schlug „${esc(b.urspruenglicheKategorie)}“ vor)</span>` : ''}${b.manuell ? ' <span class="geaendert">(vom Nutzer angelegt)</span>' : ''}</p>
  ${zusammenfassung}
  <ul>${b.beschwerden
    .map((x) => `<li><span class="nummer">NHTSA ${x.odiNumber}</span> (${esc(tagDe(x.eingegangen))}): ${esc(x.kurzfassung)}${x.unfall || x.verletzte || x.tote ? ' <span class="unfall">Unfall oder Verletzte</span>' : ''}${manuell.has(x.odiNumber) ? ' <span class="geaendert">(vom Nutzer zugeordnet)</span>' : ''}</li>`)
    .join('')}</ul>
  ${rueck}
</section>`;
    })
    .join('\n');

  const ausserhalb = p.ausgeschlossen.length
    ? `<h2>Außerhalb unseres Bereichs</h2>
<p>${p.ausgeschlossen.length} ${p.ausgeschlossen.length === 1 ? 'Beschwerde wurde' : 'Beschwerden wurden'} als nicht zum Cockpit und zur Bedienung gehörig eingeordnet und keinem Problem zugeordnet.</p>
<table><thead><tr><th>NHTSA</th><th>Thema laut KI</th></tr></thead><tbody>${p.ausgeschlossen
        .slice(0, MAX_AUSSERHALB_IM_BERICHT)
        .map((a) => `<tr><td class="nummer">${a.odiNumber}</td><td>${esc(a.label)}</td></tr>`)
        .join('')}</tbody></table>${p.ausgeschlossen.length > MAX_AUSSERHALB_IM_BERICHT ? `<p class="meta">und ${p.ausgeschlossen.length - MAX_AUSSERHALB_IM_BERICHT} weitere, vollständig im Prüfprotokoll.</p>` : ''}`
    : '';

  const rueckrufListe = p.rueckrufe.length
    ? `<h2>Offizielle Rückrufe zu diesem Fahrzeug</h2>
<table><thead><tr><th>Kampagne</th><th>Datum</th><th>Komponente</th></tr></thead><tbody>${p.rueckrufe
        .slice(0, 15)
        .map((r) => `<tr><td><a href="${esc(r.url)}">${esc(r.kampagne)}</a></td><td>${esc(r.datum ? tagDe(r.datum) : '')}</td><td>${esc(r.komponente)}</td></tr>`)
        .join('')}</tbody></table>`
    : '';

  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Honberg Insight ${esc(f.make)} ${esc(f.model)} ${f.modelYear}</title><style>${BERICHT_CSS}</style></head>
<body><div class="seite">
<div class="logozeile"><img class="logo" src="${LOGO_BERICHT}" alt="Honberg Motors AG" width="160" height="35"></div>
<div class="kopf"><div><div class="firma">Honberg Motors · Cockpit- und HMI-Design</div><h1>Honberg Insight: ${esc(f.make)} ${esc(f.model)} ${f.modelYear}</h1></div><div class="datum">Erstellt am ${esc(datumDe(p.erstellt))}<br>Lauf ${esc(p.runId)}</div></div>
<p>Auswertung von Fahrerbeschwerden zu Cockpit und Bedienung. Grundlage sind öffentliche Beschwerden der US-Behörde NHTSA, die hier stellvertretend für interne Kundentickets stehen.</p>
${cache ? `<div class="hinweis"><strong>Zwischengespeicherte Daten vom ${esc(datumDe(p.quelle.abgerufenAm))}.</strong> Die NHTSA war beim Abruf nicht erreichbar.</div>` : `<p class="meta">Daten aktuell bei der NHTSA abgerufen am ${esc(datumDe(p.quelle.abgerufenAm))}.</p>`}
<div class="kennzahlen">${kennzahl(z.beschwerden, 'Beschwerden geprüft')}${kennzahl(z.imBereich, 'im Bereich Cockpit und HMI')}${kennzahl(z.ausserhalb, 'außerhalb unseres Bereichs')}${kennzahl(z.buendel, 'Probleme gebildet')}${kennzahl(z.bestaetigt, 'Probleme bestätigt')}${kennzahl(z.verworfen, 'Probleme verworfen')}${kennzahl(z.kategorieGeaendert, 'Problemfelder geändert')}${kennzahl(z.zugeordnet, 'Beschwerden vom Nutzer zugeordnet')}</div>
<h2>Freigegebene Probleme</h2>
${tabelle}
${bestaetigt.length ? '<h2>Details je Problem</h2>' : ''}
${details}
${ausserhalb}
${rueckrufListe}
<div class="fuss">Die Einordnung, die Zusammenfassungen und die Rückruf-Vorschläge stammen von einer KI (${esc(p.modell)}) und wurden je Problem von einem Nutzer freigegeben. Die Quellen hinter jedem Satz sind NHTSA-Beschwerdenummern. Verworfene Probleme und die Einordnung jeder einzelnen Beschwerde stehen im Prüfprotokoll.</div>
</div></body></html>`;
}

export function erstelleProtokoll(a: {
  runId: string;
  modell: string;
  fahrzeug: Fahrzeug;
  quelle: Quelle;
  einstellungen: Einstellungen;
  einordnungen: Einordnung[];
  buendel: EntschiedenesBuendel[];
  ausgeschlossen: Ausgeschlossen[];
  zuordnungen: Zuordnung[];
  rueckrufe: Rueckruf[];
  jetzt: string;
}): Protokoll {
  const basis = {
    runId: a.runId,
    erstellt: a.jetzt,
    modell: a.modell,
    fahrzeug: a.fahrzeug,
    quelle: a.quelle,
    einstellungen: a.einstellungen,
    einordnungen: a.einordnungen,
    buendel: a.buendel,
    ausgeschlossen: a.ausgeschlossen,
    zuordnungen: a.zuordnungen,
    rueckrufe: a.rueckrufe,
    zusammenfassung: {
      beschwerden: a.einordnungen.length,
      imBereich: a.einordnungen.filter((e) => e.bedienproblem).length,
      ausserhalb: a.einordnungen.filter((e) => !e.bedienproblem).length,
      buendel: a.buendel.filter((b) => !b.manuell).length,
      bestaetigt: a.buendel.filter((b) => b.entscheidung === 'bestaetigt').length,
      verworfen: a.buendel.filter((b) => b.entscheidung === 'verworfen').length,
      kategorieGeaendert: a.buendel.filter((b) => b.kategorieGeaendert).length,
      zugeordnet: a.zuordnungen.length,
    },
  };
  return { ...basis, bericht: erstelleBericht(basis) };
}
