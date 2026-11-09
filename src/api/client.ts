import type { Entscheidung, Lauf } from '../gemeinsam/typen';

/** „webhook“ für den veröffentlichten Workflow, „webhook-test“ für den Testlauf im n8n-Editor. */
const WEBHOOK_PFAD: string = import.meta.env.VITE_N8N_WEBHOOK_PFAD || 'webhook';
const ZEITLIMIT_START_MS = 20_000;

export interface Start {
  runId: string;
  /** PNG als Data-URL */
  bild: string;
  beschreibung: string;
  /** Im Cockpit Lab invertierte Vorgaben. Gehen nur ins Protokoll, nie an die KI. */
  eingebaut: string[];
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

/** Legt den Lauf in der Middleware an und startet den Workflow in n8n. Wirft einen verständlichen Fehler. */
export async function starteLauf(start: Start): Promise<void> {
  const angelegt = await fetch('/api/lauf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(start),
  });
  if (!angelegt.ok) throw new Error(`Middleware: ${await lesenFehler(angelegt)}`);

  let antwort: Response;
  try {
    antwort = await fetch(`/n8n/${WEBHOOK_PFAD}/invertix-pruefung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: start.runId,
        callbackUrl: `${window.location.origin}/api/callback`,
        bild: start.bild,
        beschreibung: start.beschreibung,
        eingebaut: start.eingebaut,
      }),
      signal: AbortSignal.timeout(ZEITLIMIT_START_MS),
    });
  } catch {
    throw new Error('n8n ist nicht erreichbar. Läuft n8n auf Port 5678? (README, Schritt „n8n starten“)');
  }
  if (antwort.status === 404) {
    throw new Error(
      WEBHOOK_PFAD === 'webhook-test'
        ? 'n8n wartet nicht auf den Testaufruf. Im Editor „Execute workflow“ klicken und erneut prüfen.'
        : 'n8n kennt den Webhook nicht. Ist der Workflow importiert und veröffentlicht (README)?',
    );
  }
  if (!antwort.ok) throw new Error(`n8n hat den Entwurf abgelehnt: ${await lesenFehler(antwort)}`);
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

export const bildUrl = (runId: string) => `/api/lauf/${encodeURIComponent(runId)}/bild`;
