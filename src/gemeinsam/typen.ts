/**
 * Gemeinsame Datentypen von Dashboard, Middleware und n8n-Workflow (Honberg Insight).
 * Der Workflow liefert genau diese Formen über /api/callback.
 */

export const SCHRITTE = [
  { id: 'abruf', titel: 'Abruf', text: 'Beschwerden bei der NHTSA abrufen' },
  { id: 'einordnung', titel: 'Einordnung', text: 'Gemini ordnet jede Beschwerde ein' },
  { id: 'buendelung', titel: 'Gruppierung', text: 'Ähnliche Beschwerden zu Problemen zusammenfassen' },
  { id: 'aufbereitung', titel: 'Aufbereitung', text: 'Zusammenfassung mit Quellen und mögliche Rückrufe' },
  { id: 'freigabe', titel: 'Freigabe', text: 'Der Nutzer prüft jedes Problem' },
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

/** Einstellungen eines Laufs: wie viele Beschwerden, und welche Problemfelder die KI belegen darf. */
export interface Einstellungen {
  anzahl: number;
  problemfelder: string[];
  /** Nur Beschwerden, die ab diesem Tag (ISO, einschließlich) bei der NHTSA eingegangen sind. Ohne Angabe: kein Anfang. */
  von?: string;
  /** … und bis zu diesem Tag (ISO, einschließlich). Ohne Angabe: kein Ende. */
  bis?: string;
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

/**
 * Einordnung einer Beschwerde durch die KI. `bedienproblem` heißt: im Zuständigkeitsbereich (Cockpit und HMI).
 * Sonst steht `kategorie` auf „Außerhalb unseres Bereichs“. `vonKi`: Das Problemfeld hat die KI selbst vorgeschlagen.
 */
export interface Einordnung {
  odiNumber: number;
  bedienproblem: boolean;
  kategorie: string;
  vonKi?: boolean;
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

/** Ein Satz der Zusammenfassung mit den NHTSA-Nummern der Beschwerden, aus denen er stammt. */
export interface ZusammenfassungsSatz {
  text: string;
  quellen: number[];
}

/** Rückruf, den die KI als möglicherweise passend vorschlägt. Das ist ein Vorschlag, keine geprüfte Zuordnung. */
export interface RueckrufVorschlag {
  kampagne: string;
  grund: string;
}

export interface Buendel {
  id: string;
  /** Problemfeld */
  kategorie: string;
  /** Das Problemfeld hat die KI vorgeschlagen (steht nicht in der Liste der Einstellungen). */
  vonKi: boolean;
  label: string;
  anzahl: number;
  /** Beschwerden mit Unfall, Verletzten oder Toten laut NHTSA-Feldern */
  mitUnfall: number;
  beschwerden: BuendelBeschwerde[];
  /** Beschwerden, die der Nutzer aus „Außerhalb unseres Bereichs“ dazugegeben hat */
  manuellHinzu?: number[];
  /** Vom Nutzer neu angelegtes Problem */
  manuell?: boolean;
  zusammenfassung?: ZusammenfassungsSatz[] | null;
  rueckrufe?: RueckrufVorschlag[];
}

/** Beschwerde, die die KI als nicht zuständig eingeordnet hat. Der Nutzer kann sie einem Problem zuordnen. */
export interface Ausgeschlossen {
  odiNumber: number;
  eingegangen: string;
  label: string;
  kurzfassung: string;
  begruendung: string;
  original: string;
  unfall: boolean;
  verletzte: number;
  tote: number;
}

export type Ziel = { buendelId: string } | { neu: { label: string; kategorie: string } };

export interface Zuordnung {
  odiNumber: number;
  ziel: Ziel;
}

export type Entscheidungswert = 'bestaetigt' | 'verworfen';

export interface Entscheidung {
  buendelId: string;
  entscheidung: Entscheidungswert;
  /** Nur bei „bestaetigt“: neues Problemfeld, wenn der Nutzer es ändert */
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

/** Offizieller Rückruf der NHTSA zum Fahrzeug. */
export interface Rueckruf {
  kampagne: string;
  datum: string;
  komponente: string;
  zusammenfassung: string;
  folge: string;
  betroffeneFahrzeuge: number | null;
  url: string;
}

export interface Protokoll {
  runId: string;
  erstellt: string;
  modell: string;
  fahrzeug: Fahrzeug;
  quelle: Quelle;
  einstellungen: Einstellungen;
  einordnungen: Einordnung[];
  buendel: EntschiedenesBuendel[];
  /** Beschwerden, die außerhalb des Bereichs geblieben sind */
  ausgeschlossen: Ausgeschlossen[];
  zuordnungen: Zuordnung[];
  rueckrufe: Rueckruf[];
  zusammenfassung: {
    beschwerden: number;
    imBereich: number;
    ausserhalb: number;
    buendel: number;
    bestaetigt: number;
    verworfen: number;
    kategorieGeaendert: number;
    zugeordnet: number;
  };
  /** Bericht als eigenständiges HTML-Dokument */
  bericht: string;
}

export interface VerlaufEintrag {
  /** Zeitpunkt, an dem der Dashboard-Server die Meldung erhalten hat (ISO) */
  zeit: string;
  text: string;
  /** Optional aufklappbar: zum Beispiel Anfrage und Antwort einer KI-Abfrage */
  detail?: { titel: string; text: string }[];
}

export interface LaufDaten {
  quelle: Quelle;
  anzahlBeschwerden: number;
  anzahlBedienprobleme: number;
  buendel: Buendel[];
  ausgeschlossen: Ausgeschlossen[];
  rueckrufe: Rueckruf[];
  rueckrufeStatus: 'ok' | 'fehler';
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
  /** Kurze Klartext-Zeilen für das Systemfenster im Dashboard */
  verlauf?: { text: string; detail?: { titel: string; text: string }[] }[];
}

/** Zustand eines Laufs, wie ihn die Middleware hält und das Dashboard abfragt. */
export interface Lauf {
  runId: string;
  gestartet: string;
  aktualisiert: string;
  fahrzeug: Fahrzeug;
  einstellungen: Einstellungen;
  schritte: Record<SchrittId, SchrittStatus>;
  quelle: Quelle | null;
  anzahlBeschwerden: number | null;
  anzahlBedienprobleme: number | null;
  buendel: Buendel[] | null;
  ausgeschlossen: Ausgeschlossen[] | null;
  rueckrufe: Rueckruf[] | null;
  rueckrufeStatus: 'ok' | 'fehler' | null;
  warteAufFreigabe: boolean;
  freigabeGesendet: boolean;
  protokoll: Protokoll | null;
  protokollDatei: string | null;
  berichtDatei: string | null;
  modell: string | null;
  verlauf: VerlaufEintrag[];
  fehler: { schritt: SchrittId | null; meldung: string } | null;
}

export function leereSchritte(): Record<SchrittId, SchrittStatus> {
  return Object.fromEntries(SCHRITT_IDS.map((id) => [id, 'offen'])) as Record<SchrittId, SchrittStatus>;
}
