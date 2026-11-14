import { timingSafeEqual } from 'node:crypto';

/** Pfade, die n8n vom selben Rechner aufruft. Sie liegen nicht hinter dem Passwort, weil n8n kein Passwort mitschicken kann. */
export function istOeffentlich(pfad: string): boolean {
  return pfad === '/api/callback' || pfad.startsWith('/api/cache/');
}

const gleich = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Prüft den Kopf „Authorization: Basic …“. Benutzername ist beliebig, nur das gemeinsame Passwort zählt.
 * Ohne konfiguriertes Passwort ist alles offen (lokaler Betrieb).
 */
export function passwortOk(authorization: string | undefined, passwort: string | undefined): boolean {
  if (!passwort) return true;
  const m = /^Basic\s+(.+)$/i.exec(authorization ?? '');
  if (!m) return false;
  const klartext = Buffer.from(m[1], 'base64').toString('utf-8');
  const eingegeben = klartext.slice(klartext.indexOf(':') + 1);
  return gleich(eingegeben, passwort);
}
