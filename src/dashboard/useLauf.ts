import { useEffect, useState } from 'react';
import { holeLauf } from '../api/client';
import { laufBeendet } from '../gemeinsam/lauf';
import type { Lauf } from '../gemeinsam/typen';

const TAKT_MS = 800;
/** Wie lange ohne neue Meldung von n8n, bevor das Dashboard eine Störung anzeigt. */
const STILL_ANFANG_MS = 30_000;
const STILL_LAUFEND_MS = 150_000;

export interface LaufAnsicht {
  lauf: Lauf | null;
  /** Meldung, wenn die Middleware nicht antwortet oder n8n zu lange schweigt. */
  stoerung: string | null;
}

/**
 * Fragt den Lauf in der Middleware ab, bis er fertig oder fehlgeschlagen ist. Meldet eine Störung, wenn n8n
 * zu lange nichts meldet (außer es wartet auf die Freigabe).
 */
export function useLauf(runId: string | null): LaufAnsicht {
  const [lauf, setLauf] = useState<Lauf | null>(null);
  const [stoerung, setStoerung] = useState<string | null>(null);

  useEffect(() => {
    setLauf(null);
    setStoerung(null);
    if (!runId) return;
    let aktiv = true;
    let timer: number | undefined;
    let letzteAenderung = Date.now();
    let zuletzt = '';

    const abfragen = async () => {
      try {
        const l = await holeLauf(runId);
        if (!aktiv) return;
        if (l.aktualisiert !== zuletzt) {
          zuletzt = l.aktualisiert;
          letzteAenderung = Date.now();
        }
        setLauf(l);
        if (laufBeendet(l)) {
          setStoerung(null);
          return;
        }
        const still = Date.now() - letzteAenderung;
        const grenze = l.schritte.hochgeladen === 'offen' ? STILL_ANFANG_MS : STILL_LAUFEND_MS;
        if (!l.warteAufFreigabe && !l.freigabeGesendet && still > grenze) {
          setStoerung(
            l.schritte.hochgeladen === 'offen'
              ? 'n8n hat den Entwurf nicht bestätigt. Läuft n8n, und ist der Workflow veröffentlicht?'
              : `Seit ${Math.round(still / 1000)} Sekunden keine Rückmeldung von n8n. Der Workflow hängt oder wurde beendet.`,
          );
        } else {
          setStoerung(null);
        }
      } catch (e) {
        if (aktiv) setStoerung(`Dashboard-Server nicht erreichbar: ${(e as Error).message}`);
      }
      if (aktiv) timer = window.setTimeout(abfragen, TAKT_MS);
    };
    void abfragen();
    return () => {
      aktiv = false;
      window.clearTimeout(timer);
    };
  }, [runId]);

  return { lauf, stoerung };
}
