/**
 * Gemeinsame Datentypen von Dashboard, Middleware und n8n-Workflow (Beschwerde-Radar).
 * Der Workflow liefert genau diese Formen über /api/callback.
 */

export const SCHRITTE = [
  { id: 'abruf', titel: 'Abruf', text: 'Beschwerden bei der NHTSA abrufen' },
  { id: 'einordnung', titel: 'Einordnung', text: 'Gemini ordnet jede Beschwerde ein' },
  { id: 'buendelung', titel: 'Bündelung', text: 'Ähnliche Bedienprobleme zusammenfassen' },
  { id: 'freigabe', titel: 'Freigabe', text: 'Der Mensch prüft jedes Bündel' },
  { id: 'bericht', titel: 'Bericht', text: 'Bericht und Protokoll erstellen' },
] as const;

export type SchrittId = (typeof SCHRITTE)[number]['id'];
export const SCHRITT_IDS: SchrittId[] = SCHRITTE.map((s) => s.id);

export type SchrittStatus = 'offen' | 'laeuft' | 'fertig' | 'fehler' | 'uebersprungen';
export const SCHRITT_STATUS: SchrittStatus[] = ['offen', 'laeuft', 'fertig', 'fehler', 'uebersprungen'];

export interface Fahrzeug {
  make: string;
  model: string;
  modelYear: number;
}

/** Eine Beschwerde, wie sie die NHTSA liefert (nur die benötigten Felder). Unfall und Verletzte kommen von der NHTSA, nicht von der KI. */
export interface Beschwerde {
  odiNumber: number;
  /** Datum der Beschwerde, ISO (JJJJ-MM-TT) */
  eingegangen: string;
  vorfall: string | null;
  text: string;
  komponenten: string;
  unfall: boolean;
  feuer: boolean;
  verletzte: number;
  tote: number;
}

/** Einordnung einer Beschwerde durch die KI. */
export interface Einordnung {
  odiNumber: number;
  bedienproblem: boolean;
  kategorie: string;
  label: string;
  kurzfassung: string;
  begruendung: string;
}

export interface BuendelBeschwerde {
  odiNumber: number;
  eingegangen: string;
  kurzfassung: string;
  begruendung: string;
  /** Originaltext der NHTSA, englisch */
  original: string;
  unfall: boolean;
  verletzte: number;
  tote: number;
}

export interface Buendel {
  id: string;
  kategorie: string;
  label: string;
  anzahl: number;
  /** Beschwerden mit Unfall, Verletzten oder Toten laut NHTSA-Feldern */
  mitUnfall: number;
  beschwerden: BuendelBeschwerde[];
}

export type Entscheidungswert = 'bestaetigt' | 'verworfen';

export interface Entscheidung {
  buendelId: string;
  entscheidung: Entscheidungswert;
  /** Nur bei „bestaetigt“: neue Kategorie, wenn der Mensch sie ändert */
  kategorie?: string;
}

export interface EntschiedenesBuendel extends Buendel {
  entscheidung: Entscheidungswert;
  urspruenglicheKategorie: string;
  kategorieGeaendert: boolean;
  entschiedenAm: string;
}

export interface Quelle {
  /** „live“: frisch von der NHTSA. „cache“: Zwischenspeicher, weil die NHTSA nicht erreichbar war. */
  art: 'live' | 'cache';
  abgerufenAm: string;
}

export interface Protokoll {
  runId: string;
  erstellt: string;
  modell: string;
  fahrzeug: Fahrzeug;
  quelle: Quelle;
  einordnungen: Einordnung[];
  buendel: EntschiedenesBuendel[];
  zusammenfassung: { beschwerden: number; bedienprobleme: number; buendel: number; bestaetigt: number; verworfen: number; kategorieGeaendert: number };
  /** Bericht als eigenständiges HTML-Dokument */
  bericht: string;
}

export interface LaufDaten {
  quelle: Quelle;
  anzahlBeschwerden: number;
  anzahlBedienprobleme: number;
  buendel: Buendel[];
  resumeUrl: string;
  protokoll: Protokoll;
  protokollDatei: string | null;
  berichtDatei: string | null;
  modell: string;
}

export interface Ereignis {
  schritt: SchrittId;
  status: SchrittStatus;
}

/** Nachricht, die n8n an /api/callback schickt. */
export interface Meldung {
  runId: string;
  ereignisse?: Ereignis[];
  fehler?: { schritt?: SchrittId; meldung: string };
  daten?: Partial<LaufDaten>;
}

/** Zustand eines Laufs, wie ihn die Middleware hält und das Dashboard abfragt. */
export interface Lauf {
  runId: string;
  gestartet: string;
  aktualisiert: string;
  fahrzeug: Fahrzeug;
  schritte: Record<SchrittId, SchrittStatus>;
  quelle: Quelle | null;
  anzahlBeschwerden: number | null;
  anzahlBedienprobleme: number | null;
  buendel: Buendel[] | null;
  warteAufFreigabe: boolean;
  freigabeGesendet: boolean;
  protokoll: Protokoll | null;
  protokollDatei: string | null;
  berichtDatei: string | null;
  modell: string | null;
  fehler: { schritt: SchrittId | null; meldung: string } | null;
}

export function leereSchritte(): Record<SchrittId, SchrittStatus> {
  return Object.fromEntries(SCHRITT_IDS.map((id) => [id, 'offen'])) as Record<SchrittId, SchrittStatus>;
}
