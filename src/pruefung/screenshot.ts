import { domToPng } from 'modern-screenshot';

const MAX_BREITE = 1400;
const ZEITLIMIT_MS = 20_000;

/**
 * Screenshot des Cockpits als PNG-Data-URL. Verwendet modern-screenshot: html-to-image ließ im Test alle SVG-Inhalte
 * (Tachos, Karte, Spuransicht, Logo) weg.
 */
export async function cockpitScreenshot(): Promise<string> {
  const element = document.querySelector<HTMLElement>('[data-testid="cockpit"]');
  if (!element) throw new Error('Das Cockpit ist gerade nicht sichtbar. Bitte in die Ansicht „Cockpit Lab“ wechseln.');
  await document.fonts.ready;
  const aufnahme = domToPng(element, {
    scale: Math.min(1, MAX_BREITE / element.offsetWidth),
    backgroundColor: '#0d1014',
  });
  const zeit = new Promise<never>((_, nein) =>
    setTimeout(() => nein(new Error('Der Screenshot hat zu lange gedauert (über 20 Sekunden).')), ZEITLIMIT_MS),
  );
  const bild = await Promise.race([aufnahme, zeit]);
  if (!bild.startsWith('data:image/png;base64,') || bild.length < 5000) {
    throw new Error('Der Screenshot ist leer oder fehlerhaft.');
  }
  return bild;
}
