import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { neuerLauf, pruefeFreigabe, pruefeMeldung, wendeMeldungAn } from '../src/gemeinsam/lauf';
import type { Lauf } from '../src/gemeinsam/typen';

interface Eintrag {
  lauf: Lauf;
  /** Adresse, unter der der Wait-Knoten von n8n auf die Freigabe wartet. Bleibt in der Middleware. */
  resumeUrl: string | null;
  bild: Buffer | null;
}

export interface ServerOptionen {
  /** Adresse von n8n, z. B. http://127.0.0.1:5678 */
  n8nUrl: string;
  /** „webhook“ (veröffentlicht) oder „webhook-test“ (Testlauf im Editor) */
  webhookPfad: string;
}

const MAX_LAEUFE = 20;

function lesen(req: IncomingMessage, grenze: number): Promise<string> {
  return new Promise((ok, fehler) => {
    const teile: Buffer[] = [];
    let groesse = 0;
    req.on('data', (t: Buffer) => {
      groesse += t.length;
      if (groesse > grenze) {
        fehler(new Error('Nachricht zu groß'));
        req.destroy();
        return;
      }
      teile.push(t);
    });
    req.on('end', () => ok(Buffer.concat(teile).toString('utf-8')));
    req.on('error', fehler);
  });
}

function antworten(res: ServerResponse, status: number, daten: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(daten));
}

/**
 * Kleine Middleware im Vite-Server: Sie nimmt die Rückmeldungen der n8n-Knoten entgegen, hält den Stand jedes Laufs im
 * Arbeitsspeicher und leitet die Freigabe aus dem Dashboard an den Wait-Knoten von n8n weiter.
 */
export function invertixServer(optionen: ServerOptionen): Plugin {
  const laeufe = new Map<string, Eintrag>();
  const n8n = new URL(optionen.n8nUrl);

  const behalten = () => {
    while (laeufe.size > MAX_LAEUFE) laeufe.delete(laeufe.keys().next().value as string);
  };

  return {
    name: 'invertix-server',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res, weiter) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const teile = url.pathname.split('/').filter(Boolean);
        try {
          // GET /api/n8n-status: läuft n8n, und ist der Workflow veröffentlicht (Webhook registriert)?
          if (req.method === 'GET' && teile[0] === 'n8n-status') {
            try {
              const r = await fetch(new URL('/healthz', n8n), { signal: AbortSignal.timeout(2000) });
              if (!r.ok) return antworten(res, 200, { erreichbar: false, workflowBereit: null });
              // Im Testmodus ist der Webhook nur nach "Execute workflow" im Editor registriert, das lässt sich nicht vorab prüfen.
              if (optionen.webhookPfad !== 'webhook') return antworten(res, 200, { erreichbar: true, workflowBereit: null });
              // Ein GET auf einen nur für POST registrierten Webhook antwortet anders als auf einen unbekannten Pfad.
              const w = await fetch(new URL('/webhook/invertix-pruefung', n8n), { signal: AbortSignal.timeout(2000) });
              const text = await w.text();
              return antworten(res, 200, { erreichbar: true, workflowBereit: text.includes('not registered for GET') });
            } catch {
              return antworten(res, 200, { erreichbar: false, workflowBereit: null });
            }
          }

          // POST /api/lauf: Lauf anlegen, bevor der Workflow gestartet wird
          if (req.method === 'POST' && teile[0] === 'lauf' && teile.length === 1) {
            const body = JSON.parse(await lesen(req, 25_000_000));
            if (typeof body.runId !== 'string' || !/^[\w-]{8,80}$/.test(body.runId)) {
              return antworten(res, 400, { fehler: 'runId ungültig' });
            }
            const bild =
              typeof body.bild === 'string' && body.bild.startsWith('data:image/png;base64,')
                ? Buffer.from(body.bild.split(',')[1], 'base64')
                : null;
            const eingebaut = Array.isArray(body.eingebaut) ? body.eingebaut.filter((x: unknown) => typeof x === 'string') : [];
            const lauf = neuerLauf(body.runId, String(body.beschreibung ?? ''), eingebaut, bild !== null);
            laeufe.set(lauf.runId, { lauf, resumeUrl: null, bild });
            behalten();
            return antworten(res, 201, lauf);
          }

          // GET /api/lauf/:id und /api/lauf/:id/bild
          if (req.method === 'GET' && teile[0] === 'lauf' && teile[1]) {
            const eintrag = laeufe.get(teile[1]);
            if (!eintrag) return antworten(res, 404, { fehler: 'Lauf unbekannt' });
            if (teile[2] === 'bild') {
              if (!eintrag.bild) return antworten(res, 404, { fehler: 'Kein Bild' });
              res.setHeader('Content-Type', 'image/png');
              res.setHeader('Cache-Control', 'no-store');
              return res.end(eintrag.bild);
            }
            return antworten(res, 200, eintrag.lauf);
          }

          // POST /api/callback: Rückmeldung eines n8n-Knotens
          if (req.method === 'POST' && teile[0] === 'callback') {
            const geprueft = pruefeMeldung(JSON.parse(await lesen(req, 5_000_000)));
            if (!geprueft.ok) return antworten(res, 400, { fehler: geprueft.fehler });
            const eintrag = laeufe.get(geprueft.wert.runId);
            if (!eintrag) return antworten(res, 404, { fehler: 'Lauf unbekannt' });
            eintrag.lauf = wendeMeldungAn(eintrag.lauf, geprueft.wert, (u) => (eintrag.resumeUrl = u));
            return antworten(res, 200, { ok: true });
          }

          // POST /api/freigabe/:id: Entscheidungen an den Wait-Knoten weitergeben
          if (req.method === 'POST' && teile[0] === 'freigabe' && teile[1]) {
            const eintrag = laeufe.get(teile[1]);
            if (!eintrag) return antworten(res, 404, { fehler: 'Lauf unbekannt' });
            if (!eintrag.lauf.warteAufFreigabe || !eintrag.resumeUrl || !eintrag.lauf.befunde) {
              return antworten(res, 409, { fehler: 'Der Workflow wartet gerade nicht auf eine Freigabe.' });
            }
            const body = JSON.parse(await lesen(req, 1_000_000));
            const geprueft = pruefeFreigabe(eintrag.lauf.befunde, body.entscheidungen);
            if (!geprueft.ok) return antworten(res, 400, { fehler: geprueft.fehler });
            // Nur Pfad und Abfrage der Adresse übernehmen; der Rechner ist immer das konfigurierte n8n.
            const ziel = new URL(eintrag.resumeUrl);
            const resume = new URL(ziel.pathname + ziel.search, n8n);
            let antwort: Response;
            try {
              antwort = await fetch(resume, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ runId: eintrag.lauf.runId, entscheidungen: geprueft.wert }),
                signal: AbortSignal.timeout(15000),
              });
            } catch (e) {
              return antworten(res, 502, { fehler: `n8n nicht erreichbar: ${(e as Error).message}` });
            }
            if (!antwort.ok) return antworten(res, 502, { fehler: `n8n hat die Freigabe abgelehnt (HTTP ${antwort.status}).` });
            eintrag.lauf = { ...eintrag.lauf, freigabeGesendet: true, warteAufFreigabe: false, aktualisiert: new Date().toISOString() };
            return antworten(res, 200, { ok: true });
          }

          return weiter();
        } catch (e) {
          return antworten(res, 400, { fehler: (e as Error).message });
        }
      });
    },
  };
}
