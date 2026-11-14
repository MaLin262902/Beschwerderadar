import type { Entscheidung, Fahrzeug, Lauf } from '../gemeinsam/typen';

export interface Start {
  runId: string;
  fahrzeug: Fahrzeug;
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
}

export async function n8nStatus(): Promise<N8nStatus> {
  try {
    const r = await fetch('/api/n8n-status', { cache: 'no-store' });
    return (await r.json()) as N8nStatus;
  } catch {
    return { erreichbar: false, workflowBereit: null };
  }
}

/** Kurztext für die Anzeige im Kopf und im Cockpit Lab. */
export function n8nText(s: N8nStatus | null): { text: string; stufe: 'unbekannt' | 'gut' | 'warnung' } {
  if (!s) return { text: 'wird geprüft …', stufe: 'unbekannt' };
  if (!s.erreichbar) return { text: 'nicht erreichbar (README, „n8n starten“)', stufe: 'warnung' };
  if (s.workflowBereit === false) return { text: 'läuft, aber der Workflow ist nicht veröffentlicht oder startet noch', stufe: 'warnung' };
  if (s.workflowBereit === null) return { text: 'erreichbar (Testmodus: im Editor „Execute workflow“ klicken)', stufe: 'gut' };
  return { text: 'bereit', stufe: 'gut' };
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

export async function holeLauf(runId: string): Promise<Lauf> {
  const r = await fetch(`/api/lauf/${encodeURIComponent(runId)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Lauf nicht abrufbar: ${await lesenFehler(r)}`);
  return (await r.json()) as Lauf;
}

export async function sendeFreigabe(runId: string, entscheidungen: Entscheidung[]): Promise<void> {
  const r = await fetch(`/api/freigabe/${encodeURIComponent(runId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entscheidungen }),
  });
  if (!r.ok) throw new Error(await lesenFehler(r));
}
