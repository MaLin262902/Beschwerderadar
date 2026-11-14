import type { Einstellungen, Fahrzeug, Lauf, Zuordnung } from '../gemeinsam/typen';
import type { Entscheidung } from '../gemeinsam/typen';

export interface Start {
  runId: string;
  fahrzeug: Fahrzeug;
  einstellungen: Einstellungen;
}

async function lesenFehler(r: Response): Promise<string> {
  try {
    const j = await r.json();
    if (j && typeof j.fehler === 'string') return j.fehler;
    if (j && typeof j.message === 'string') return j.message;
  } catch {
    /* keine JSON-Antwort */
  }
  return `HTTP ${r.status}`;
}

export interface N8nStatus {
  erreichbar: boolean;
  /** Ob der veröffentlichte Workflow auf Aufrufe wartet. null, wenn das nicht prüfbar ist (Testmodus, n8n aus). */
  workflowBereit: boolean | null;
  /** Ob ein Gemini-Schlüssel hinterlegt ist (der Schlüssel selbst bleibt auf dem Server). */
  gemini?: boolean | null;
  modell?: string | null;
  /** Ob die NHTSA erreichbar ist */
  nhtsa?: boolean;
}

export async function n8nStatus(): Promise<N8nStatus> {
  try {
    const r = await fetch('/api/n8n-status', { cache: 'no-store' });
    return (await r.json()) as N8nStatus;
  } catch {
    return { erreichbar: false, workflowBereit: null };
  }
}

export interface SystemZeile {
  name: string;
  ok: boolean | null;
  text: string;
}

export interface SystemAnsicht {
  text: string;
  stufe: 'unbekannt' | 'gut' | 'warnung';
  zeilen: SystemZeile[];
}

/** Gesamtstatus für den Kopf („System bereit“) und die Einzelzeilen für die Hover-Anzeige. */
export function systemStatus(s: N8nStatus | null): SystemAnsicht {
  if (!s) return { text: 'System wird geprüft …', stufe: 'unbekannt', zeilen: [] };
  const workflow: SystemZeile = !s.erreichbar
    ? { name: 'Workflow', ok: null, text: 'nicht prüfbar, weil n8n nicht erreichbar ist' }
    : s.workflowBereit === null
      ? { name: 'Workflow', ok: true, text: 'Testmodus: im Editor „Execute workflow“ klicken' }
      : s.workflowBereit
        ? { name: 'Workflow', ok: true, text: 'veröffentlicht, wartet auf Aufrufe' }
        : { name: 'Workflow', ok: false, text: 'nicht veröffentlicht oder startet noch' };
  const zeilen: SystemZeile[] = [
    s.erreichbar ? { name: 'n8n', ok: true, text: 'läuft und ist erreichbar' } : { name: 'n8n', ok: false, text: 'nicht erreichbar (README, „n8n starten“)' },
    workflow,
    s.gemini === false
      ? { name: 'Gemini', ok: false, text: 'kein Schlüssel hinterlegt (.env, GEMINI_API_KEY)' }
      : s.gemini === true
        ? { name: 'Gemini', ok: true, text: `Schlüssel hinterlegt${s.modell ? `, Modell ${s.modell}` : ''}` }
        : { name: 'Gemini', ok: null, text: 'nicht geprüft' },
    s.nhtsa === false
      ? { name: 'NHTSA', ok: false, text: 'nicht erreichbar, der Lauf nutzt dann den Zwischenspeicher' }
      : s.nhtsa === true
        ? { name: 'NHTSA', ok: true, text: 'erreichbar' }
        : { name: 'NHTSA', ok: null, text: 'nicht geprüft' },
  ];
  const bereit = s.erreichbar && s.workflowBereit !== false && s.gemini !== false;
  return bereit ? { text: 'System bereit', stufe: 'gut', zeilen } : { text: 'System nicht bereit', stufe: 'warnung', zeilen };
}

/** Startet den Lauf über den Dashboard-Server (er legt ihn an und ruft n8n auf). Wirft einen verständlichen Fehler. */
export async function starteLauf(start: Start): Promise<void> {
  let antwort: Response;
  try {
    antwort = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(start),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error('Der Dashboard-Server antwortet nicht.');
  }
  if (!antwort.ok) throw new Error(await lesenFehler(antwort));
}

export interface Verfuegbar {
  gesamt: number;
  aeltestes: string | null;
  neuestes: string | null;
  letzte: { monate: number; anzahl: number }[];
  tage: string[];
}

/** Anzahl der Beschwerden bei der NHTSA zu einem Fahrzeug der Auswahl (Index in FAHRZEUGE). Gibt null zurück, wenn sie nicht abrufbar ist. */
export async function holeVerfuegbar(fahrzeug: number): Promise<Verfuegbar | null> {
  try {
    const r = await fetch(`/api/verfuegbar/${fahrzeug}`, { cache: 'no-store' });
    return r.ok ? ((await r.json()) as Verfuegbar) : null;
  } catch {
    return null;
  }
}

export async function holeLauf(runId: string): Promise<Lauf> {
  const r = await fetch(`/api/lauf/${encodeURIComponent(runId)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Lauf nicht abrufbar: ${await lesenFehler(r)}`);
  return (await r.json()) as Lauf;
}

export async function sendeFreigabe(runId: string, entscheidungen: Entscheidung[], zuordnungen: Zuordnung[]): Promise<void> {
  const r = await fetch(`/api/freigabe/${encodeURIComponent(runId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entscheidungen, zuordnungen }),
  });
  if (!r.ok) throw new Error(await lesenFehler(r));
}
