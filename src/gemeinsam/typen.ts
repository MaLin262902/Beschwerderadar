/**
 * Gemeinsame Datentypen von Dashboard, Middleware und n8n-Workflow.
 * Der Workflow (n8n/workflow.json) liefert genau diese Formen über /api/callback.
 */

export const SCHRITTE = [
  { id: 'hochgeladen', titel: 'Hochgeladen', text: 'Screenshot und Beschreibung sind in n8n angekommen' },
  { id: 'ki-pruefung', titel: 'KI-Prüfung', text: 'Gemini vergleicht den Entwurf mit den 11 Vorgaben' },
  { id: 'inversion', titel: 'Inversion', text: 'Gemini fragt: Wie führt dieser Entwurf zu einem Unfall?' },
  { id: 'rueckrufsuche', titel: 'Rückrufsuche', text: 'Suche in der NHTSA-Rückrufdatenbank' },
  { id: 'bewertung', titel: 'Bewertung', text: 'Risikostufe je Befund' },
  { id: 'freigabe', titel: 'Freigabe', text: 'Der Mensch bestätigt oder verwirft jeden Befund' },
  { id: 'fertig', titel: 'Fertig', text: 'Prüfprotokoll gespeichert' },
] as const;

export type SchrittId = (typeof SCHRITTE)[number]['id'];
export const SCHRITT_IDS: SchrittId[] = SCHRITTE.map((s) => s.id);

export type SchrittStatus = 'offen' | 'laeuft' | 'fertig' | 'fehler' | 'uebersprungen';
export const SCHRITT_STATUS: SchrittStatus[] = ['offen', 'laeuft', 'fertig', 'fehler', 'uebersprungen'];

export type Bewertung = 'erfuellt' | 'verletzt' | 'unklar';
export const BEWERTUNGEN: Bewertung[] = ['erfuellt', 'verletzt', 'unklar'];
/** Worauf die Bewertung beruht. Nicht visuell prüfbare Vorgaben sind immer „beschreibung“. */
export type Grundlage = 'bild' | 'beschreibung';

export type Risikostufe = 'kritisch' | 'hoch' | 'mittel' | 'niedrig';
export const RISIKOSTUFEN: Risikostufe[] = ['kritisch', 'hoch', 'mittel', 'niedrig'];

/** Bereich im Screenshot: [oben, links, unten, rechts], jeweils 0 bis 1000 (Konvention von Gemini). */
export type Bereich = [number, number, number, number];

export interface VorgabeErgebnis {
  id: string;
  bewertung: Bewertung;
  grundlage: Grundlage;
  begruendung: string;
  /** Was im Bild (bzw. in der Beschreibung) zu dieser Bewertung geführt hat. */
  beleg: string;
  bereich?: Bereich | null;
}

export interface Rueckruf {
  kampagne: string;
  hersteller: string;
  fahrzeug: string;
  komponente: string;
  zusammenfassung: string;
  folge: string;
  betroffeneFahrzeuge: number | null;
  datum: string;
  url: string;
}

/**
 * „treffer“: Ergebnis der Suche. „keiner“: Die Suche lief, hat aber nichts Passendes ergeben.
 * „fehler“: Die NHTSA-Abfrage ist fehlgeschlagen.
 */
export type RueckrufStatus = 'treffer' | 'keiner' | 'fehler';

export interface Befund {
  id: string;
  vorgabeId: string;
  vorgabe: string;
  bewertung: Bewertung;
  begruendung: string;
  beleg: string;
  bereich?: Bereich | null;
  szenario: { titel: string; ablauf: string; folge: string };
  schwere: number;
  wahrscheinlichkeit: number;
  risiko: Risikostufe;
  risikoBegruendung: string;
  rueckrufStatus: RueckrufStatus;
  /** Nur ein echter Suchtreffer. Der fest hinterlegte Referenzfall steht getrennt in `Lauf.referenzfall`. */
  rueckruf: Rueckruf | null;
  suchbegriffe: string[];
}

/**
 * Fest hinterlegter Fall aus Beleg 1 (Tesla 24V-051). Er wird über seine Kampagnennummer abgerufen, nicht
 * gesucht, und im Dashboard immer als „Referenzfall“ gekennzeichnet.
 */
export interface Referenzfall {
  status: 'abgerufen' | 'fehler';
  rueckruf: Rueckruf | null;
  hinweis: string;
}

export type Entscheidungswert = 'bestaetigt' | 'verworfen';

export interface Entscheidung {
  befundId: string;
  entscheidung: Entscheidungswert;
}

export interface Abgleich {
  /** Im Cockpit Lab invertierte Vorgaben, die am Bild prüfbar sind. */
  eingebaut: string[];
  gefunden: string[];
  verpasst: string[];
  zusaetzlich: string[];
  /** Eingebaute Vorgaben, die nicht am Bild prüfbar sind und deshalb nicht mitgezählt werden. */
  nichtPruefbar: string[];
}

export interface Protokoll {
  runId: string;
  erstellt: string;
  modell: string;
  beschreibung: string;
  vorgaben: VorgabeErgebnis[];
  befunde: (Befund & { entscheidung: Entscheidungswert; entschiedenAm: string })[];
  referenzfall: Referenzfall | null;
  abgleich: Abgleich;
  zusammenfassung: { befunde: number; bestaetigt: number; verworfen: number };
}

export interface LaufDaten {
  vorgaben: VorgabeErgebnis[];
  gesamteindruck: string;
  befunde: Befund[];
  referenzfall: Referenzfall;
  resumeUrl: string;
  protokoll: Protokoll;
  protokollDatei: string | null;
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
  beschreibung: string;
  eingebaut: string[];
  hatBild: boolean;
  schritte: Record<SchrittId, SchrittStatus>;
  vorgaben: VorgabeErgebnis[] | null;
  gesamteindruck: string | null;
  befunde: Befund[] | null;
  referenzfall: Referenzfall | null;
  warteAufFreigabe: boolean;
  freigabeGesendet: boolean;
  protokoll: Protokoll | null;
  protokollDatei: string | null;
  modell: string | null;
  fehler: { schritt: SchrittId | null; meldung: string } | null;
}

export function leereSchritte(): Record<SchrittId, SchrittStatus> {
  return Object.fromEntries(SCHRITT_IDS.map((id) => [id, 'offen'])) as Record<SchrittId, SchrittStatus>;
}
