import { describe, expect, it } from 'vitest';
import { istOeffentlich, passwortOk } from './auth';

const basic = (benutzer: string, passwort: string) => 'Basic ' + Buffer.from(`${benutzer}:${passwort}`).toString('base64');

describe('Passwortschutz', () => {
  it('ohne konfiguriertes Passwort ist alles offen', () => {
    expect(passwortOk(undefined, undefined)).toBe(true);
    expect(passwortOk(undefined, '')).toBe(true);
  });

  it('verlangt das richtige Passwort, der Benutzername ist egal', () => {
    expect(passwortOk(basic('irgendwer', 'geheim'), 'geheim')).toBe(true);
    expect(passwortOk(basic('', 'geheim'), 'geheim')).toBe(true);
    expect(passwortOk(basic('x', 'falsch'), 'geheim')).toBe(false);
    expect(passwortOk(basic('x', 'geheim1'), 'geheim')).toBe(false);
    expect(passwortOk(undefined, 'geheim')).toBe(false);
    expect(passwortOk('Bearer abc', 'geheim')).toBe(false);
  });

  it('ein Passwort mit Doppelpunkt funktioniert', () => {
    expect(passwortOk(basic('u', 'a:b'), 'a:b')).toBe(true);
  });

  it('nur die Rückmeldungen von n8n und der Zwischenspeicher liegen offen', () => {
    expect(istOeffentlich('/api/callback')).toBe(true);
    expect(istOeffentlich('/api/cache/tesla-model-3-2023')).toBe(true);
    expect(istOeffentlich('/api/start')).toBe(false);
    expect(istOeffentlich('/api/lauf/abc')).toBe(false);
    expect(istOeffentlich('/api/freigabe/abc')).toBe(false);
    expect(istOeffentlich('/')).toBe(false);
  });
});
