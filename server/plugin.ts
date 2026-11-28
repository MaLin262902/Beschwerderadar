import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';
import { istFahrzeug, neuerLauf, pruefeMeldung, wendeMeldungAn } from '../src/gemeinsam/lauf';
import { istOeffentlich, passwortOk } from './auth';
import { FAHRZEUGE, istFahrzeugErlaubt, normalisiereBeschwerden, pruefeEinstellungen, pruefeEntscheidungen, pruefeZuordnungen, zeitraumUebersicht } from '../src/gemeinsam/radar';
import type { Lauf } from '../src/gemeinsam/typen';

interface Eintrag {
  lauf: Lauf;
  /** Adresse, unter der der Wait-Knoten von n8n auf die Freigabe wartet. Bleibt in der Middleware. */
  resumeUrl: string | null;
}

export interface ServerOptionen {
  /** Adresse von n8n, z. B. http://127.0.0.1:5678 */
  n8nUrl: string;
  /** „webhook“ (veröffentlicht) oder „webhook-test“ (Testlauf im Editor) */
  webhookPfad: string;
  /** Ordner für die zwischengespeicherten NHTSA-Abrufe */
  cacheOrdner: string;
  /** Adresse dieses Servers, wie n8n sie vom selben Rechner erreicht, z. B. http://localhost:5173 */
  callbackBasis: string;
  /** Gemeinsames Passwort für alles außer den Rückmeldungen von n8n. Leer: kein Passwort (lokaler Betrieb). */
  passwort?: string;
  /** Ob ein Gemini-Schlüssel in der .env steht (nur für die Statusanzeige, der Schlüssel selbst bleibt bei n8n). */
  geminiSchluessel?: boolean;
  geminiModell?: string;
  /** Adresse der NHTSA für die Erreichbarkeitsprüfung */
  nhtsaUrl?: string;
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

  // Erreichbarkeit der NHTSA, höchstens einmal je Minute geprüft
  let nhtsaStand: { zeit: number; erreichbar: boolean } | null = null;
  const nhtsaErreichbar = async (): Promise<boolean> => {
    if (nhtsaStand && Date.now() - nhtsaStand.zeit < 60_000) return nhtsaStand.erreichbar;
    let erreichbar = false;
    try {
      const r = await fetch(optionen.nhtsaUrl ?? 'https://api.nhtsa.gov', { method: 'HEAD', signal: AbortSignal.timeout(3000) });
      erreichbar = r.status < 500;
    } catch {
      erreichbar = false;
    }
    nhtsaStand = { zeit: Date.now(), erreichbar };
    return erreichbar;
  };

  // Zahl der Beschwerden je Fahrzeug bei der NHTSA, zehn Minuten gemerkt (für die Zeitraum-Auswahl in den Einstellungen)
  const uebersichten = new Map<number, { zeit: number; daten: ReturnType<typeof zeitraumUebersicht> }>();

  const behalten = () => {
    while (laeufe.size > MAX_LAEUFE) laeufe.delete(laeufe.keys().next().value as string);
  };

  const registriere = (middlewares: Connect.Server) => {
    // Passwortschutz für alles, was nicht n8n selbst vom eigenen Rechner aufruft
    middlewares.use((req, res, weiter) => {
      const pfad = (req.url ?? '/').split('?')[0];
      if (istOeffentlich(pfad) || passwortOk(req.headers.authorization, optionen.passwort)) return weiter();
      res.statusCode = 401;
      res.setHeader('WWW-Authenticate', 'Basic realm="Honberg Insight", charset="UTF-8"');
      res.end('Passwort erforderlich');
    });

    {
      middlewares.use('/api', async (req, res, weiter) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const teile = url.pathname.split('/').filter(Boolean);
        try {
          // GET /api/n8n-status: läuft n8n, und ist der Workflow veröffentlicht (Webhook registriert)?
          if (req.method === 'GET' && teile[0] === 'n8n-status') {
            const zusatz = { gemini: optionen.geminiSchluessel ?? null, modell: optionen.geminiModell ?? null, nhtsa: await nhtsaErreichbar() };
            try {
              const r = await fetch(new URL('/healthz', n8n), { signal: AbortSignal.timeout(2000) });
              if (!r.ok) return antworten(res, 200, { erreichbar: false, workflowBereit: null, ...zusatz });
              // Im Testmodus ist der Webhook nur nach "Execute workflow" im Editor registriert, das lässt sich nicht vorab prüfen.
              if (optionen.webhookPfad !== 'webhook') return antworten(res, 200, { erreichbar: true, workflowBereit: null, ...zusatz });
              // Die Vorab-Anfrage (OPTIONS) nennt die Methoden eines registrierten Webhooks. Anders als ein GET startet sie nichts
              // und füllt das Protokoll von n8n nicht mit Fehlermeldungen.
              const w = await fetch(new URL('/webhook/beschwerde-radar', n8n), {
                method: 'OPTIONS',
                headers: { Origin: optionen.callbackBasis, 'Access-Control-Request-Method': 'POST' },
                signal: AbortSignal.timeout(2000),
              });
              const methoden = w.headers.get('access-control-allow-methods') ?? '';
              return antworten(res, 200, { erreichbar: true, workflowBereit: w.ok && methoden.includes('POST'), ...zusatz });
            } catch {
              return antworten(res, 200, { erreichbar: false, workflowBereit: null, ...zusatz });
            }
          }

          // GET /api/verfuegbar/:nr: wie viele Beschwerden die NHTSA zu einem Fahrzeug der Auswahl führt, insgesamt und je Zeitraum
          if (req.method === 'GET' && teile[0] === 'verfuegbar' && teile[1] !== undefined) {
            const nr = Number(teile[1]);
            const f = FAHRZEUGE[nr];
            if (!Number.isInteger(nr) || !f) return antworten(res, 404, { fehler: 'Fahrzeug unbekannt' });
            const gemerkt = uebersichten.get(nr);
            if (gemerkt && Date.now() - gemerkt.zeit < 600_000) return antworten(res, 200, gemerkt.daten);
            try {
              const basis = optionen.nhtsaUrl ?? 'https://api.nhtsa.gov';
              const r = await fetch(`${basis}/complaints/complaintsByVehicle?make=${encodeURIComponent(f.make)}&model=${encodeURIComponent(f.model)}&modelYear=${f.modelYear}`, { signal: AbortSignal.timeout(25_000) });
              if (!r.ok) return antworten(res, 502, { fehler: `Die NHTSA antwortet mit HTTP ${r.status}.` });
              const daten = zeitraumUebersicht(normalisiereBeschwerden(((await r.json()) as { results?: unknown }).results), new Date());
              uebersichten.set(nr, { zeit: Date.now(), daten });
              return antworten(res, 200, daten);
            } catch {
              return antworten(res, 502, { fehler: 'Die NHTSA ist gerade nicht erreichbar.' });
            }
          }

          // POST /api/start: Lauf anlegen und den Workflow in n8n starten. Die Rückmelde-Adresse setzt der Server selbst (lokal),
          // damit n8n nie über die öffentliche Adresse und das Passwort zurückmelden muss.
          if (req.method === 'POST' && teile[0] === 'start' && teile.length === 1) {
            const body = JSON.parse(await lesen(req, 100_000));
            if (typeof body.runId !== 'string' || !/^[\w-]{8,80}$/.test(body.runId)) return antworten(res, 400, { fehler: 'runId ungültig' });
            if (!istFahrzeug(body.fahrzeug) || !istFahrzeugErlaubt(body.fahrzeug)) return antworten(res, 400, { fehler: 'Fahrzeug ungültig. Es sind nur die Fahrzeuge der Auswahl möglich.' });
            const einst = pruefeEinstellungen(body.einstellungen);
            if (!einst.ok) return antworten(res, 400, { fehler: einst.fehler });
            const lauf = neuerLauf(body.runId, body.fahrzeug, einst.einstellungen);
            laeufe.set(lauf.runId, { lauf, resumeUrl: null });
            behalten();
            let antwort: Response;
            try {
              antwort = await fetch(new URL(`/${optionen.webhookPfad}/beschwerde-radar`, n8n), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ runId: lauf.runId, callbackUrl: `${optionen.callbackBasis}/api/callback`, fahrzeug: lauf.fahrzeug, einstellungen: lauf.einstellungen }),
                signal: AbortSignal.timeout(20_000),
              });
            } catch {
              laeufe.delete(lauf.runId);
              return antworten(res, 502, { fehler: 'n8n ist nicht erreichbar. Läuft n8n auf Port 5678? (README, Schritt „n8n starten“)' });
            }
            if (antwort.status === 404) {
              laeufe.delete(lauf.runId);
              return antworten(res, 502, {
                fehler:
                  optionen.webhookPfad === 'webhook-test'
                    ? 'n8n wartet nicht auf den Testaufruf. Im Editor „Execute workflow“ klicken und erneut prüfen.'
                    : 'n8n kennt den Webhook nicht. Ist der Workflow importiert und veröffentlicht (README)?',
              });
            }
            if (!antwort.ok) {
              laeufe.delete(lauf.runId);
              return antworten(res, 502, { fehler: `n8n hat den Abruf abgelehnt (HTTP ${antwort.status}).` });
            }
            return antworten(res, 201, lauf);
          }

          // GET /api/lauf/:id
          if (req.method === 'GET' && teile[0] === 'lauf' && teile[1]) {
            const eintrag = laeufe.get(teile[1]);
            if (!eintrag) return antworten(res, 404, { fehler: 'Lauf unbekannt' });
            return antworten(res, 200, eintrag.lauf);
          }

          // GET/POST /api/cache/:schluessel: Zwischenspeicher der NHTSA-Abrufe (lokale JSON-Dateien)
          if (teile[0] === 'cache' && teile[1] && /^[a-z0-9-]{3,80}$/.test(teile[1])) {
            const datei = path.join(optionen.cacheOrdner, `${teile[1]}.json`);
            if (req.method === 'POST') {
              const body = JSON.parse(await lesen(req, 10_000_000));
              if (!Array.isArray(body.beschwerden) || typeof body.abgerufenAm !== 'string') return antworten(res, 400, { fehler: 'Cache-Inhalt ungültig' });
              mkdirSync(optionen.cacheOrdner, { recursive: true });
              writeFileSync(datei, JSON.stringify(body, null, 2), 'utf-8');
              return antworten(res, 200, { ok: true });
            }
            if (req.method === 'GET') {
              try {
                return antworten(res, 200, JSON.parse(readFileSync(datei, 'utf-8')));
              } catch {
                return antworten(res, 404, { fehler: 'Kein Zwischenspeicher für dieses Fahrzeug' });
              }
            }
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
            if (!eintrag.lauf.warteAufFreigabe || !eintrag.resumeUrl || !eintrag.lauf.buendel) {
              return antworten(res, 409, { fehler: 'Der Workflow wartet gerade nicht auf eine Freigabe.' });
            }
            const body = JSON.parse(await lesen(req, 2_000_000));
            const felder = eintrag.lauf.einstellungen.problemfelder;
            const geprueft = pruefeEntscheidungen(eintrag.lauf.buendel, body.entscheidungen, felder);
            if (!geprueft.ok) return antworten(res, 400, { fehler: geprueft.fehler });
            const zugeordnet = pruefeZuordnungen(eintrag.lauf.buendel, eintrag.lauf.ausgeschlossen ?? [], geprueft.entscheidungen, felder, body.zuordnungen);
            if (!zugeordnet.ok) return antworten(res, 400, { fehler: zugeordnet.fehler });
            // Nur Pfad und Abfrage der Adresse übernehmen; der Rechner ist immer das konfigurierte n8n.
            const ziel = new URL(eintrag.resumeUrl);
            const resume = new URL(ziel.pathname + ziel.search, n8n);
            let antwort: Response;
            try {
              antwort = await fetch(resume, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ runId: eintrag.lauf.runId, entscheidungen: geprueft.entscheidungen, zuordnungen: zugeordnet.zuordnungen }),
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
    }
  };

  return {
    name: 'invertix-server',
    configureServer(server) {
      registriere(server.middlewares);
    },
    configurePreviewServer(server) {
      registriere(server.middlewares);
    },
  };
}
