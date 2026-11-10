import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Prüft den erzeugten Workflow (n8n/workflow.json) ohne n8n: Aufbau und die Code-Knoten mit Attrappen für `$input`, `$` und `$env`. */

interface N8nKnoten { name: string; type: string; disabled?: boolean; parameters: { jsCode?: string } }
interface Workflow { nodes: N8nKnoten[]; connections: Record<string, { main: ({ node: string }[] | undefined)[] }> }
type Json = Record<string, any>;

const workflow: Workflow = JSON.parse(readFileSync(new URL('../../n8n/workflow.json', import.meta.url), 'utf-8'));
const knoten = (name: string) => {
  const k = workflow.nodes.find((n) => n.name === name);
  if (!k) throw new Error(`Knoten fehlt: ${name}`);
  return k;
};

function ausfuehren(name: string, opt: { eingabe?: Json; knoten?: Record<string, Json | Json[]>; alle?: Json[]; env?: Record<string, string> }): Json[] {
  const eintraege = (opt.alle ?? [opt.eingabe ?? {}]).map((json) => ({ json }));
  const holen = (n: string) => {
    const wert = opt.knoten?.[n];
    if (!wert) throw new Error(`Knoten "${n}" wurde nicht ausgeführt`);
    const liste = (Array.isArray(wert) ? wert : [wert]).map((json) => ({ json }));
    return { first: () => liste[0], all: () => liste };
  };
  const f = new Function('$input', '$', '$env', 'Buffer', knoten(name).parameters.jsCode as string);
  return (f({ first: () => eintraege[0], all: () => eintraege }, holen, opt.env ?? {}, Buffer) as { json: Json }[]).map((e) => e.json);
}

const ENV = { GEMINI_API_KEY: 'test' };
const FAHRZEUG = { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2022 };
const roh = (odi: number, tag: number, extra: Json = {}) => ({
  odiNumber: odi, dateComplaintFiled: `01/${String(tag).padStart(2, '0')}/2026`, dateOfIncident: '01/01/2026', summary: `Display zeigt nichts ${odi}`,
  components: 'ELECTRICAL SYSTEM', crash: false, fire: false, numberOfInjuries: 0, numberOfDeaths: 0, ...extra,
});
const eingabeOk = () => ausfuehren('Eingabe prüfen', { eingabe: { body: { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', fahrzeug: FAHRZEUG } }, env: ENV })[0];

describe('Aufbau', () => {
  it('Verbindungen zeigen auf vorhandene Knoten, alle aktiven Knoten sind vom Webhook erreichbar', () => {
    const namen = new Set(workflow.nodes.map((n) => n.name));
    for (const [von, aus] of Object.entries(workflow.connections)) {
      expect(namen.has(von)).toBe(true);
      for (const liste of aus.main) for (const z of liste ?? []) expect(namen.has(z.node), z.node).toBe(true);
    }
    const erreicht = new Set(['Webhook Beschwerden']);
    const offen = ['Webhook Beschwerden'];
    while (offen.length) for (const l of workflow.connections[offen.pop()!]?.main ?? []) for (const z of l ?? []) if (!erreicht.has(z.node)) (erreicht.add(z.node), offen.push(z.node));
    const aktiv = workflow.nodes.filter((n) => !n.disabled && n.type !== 'n8n-nodes-base.stickyNote');
    expect(aktiv.filter((n) => !erreicht.has(n.name)).map((n) => n.name)).toEqual([]);
  });

  it('alle Code-Knoten sind gültiges JavaScript, der Wait-Knoten für die Freigabe ist vorhanden', () => {
    for (const k of workflow.nodes.filter((n) => n.type === 'n8n-nodes-base.code')) expect(() => new Function('$input', '$', '$env', 'Buffer', k.parameters.jsCode as string), k.name).not.toThrow();
    expect(knoten('Warten auf Freigabe').type).toBe('n8n-nodes-base.wait');
  });
});

describe('Eingabe und Abruf', () => {
  it('prüft Eingabe, Schlüssel und Rückmelde-Adresse', () => {
    expect(eingabeOk()).toMatchObject({ ok: true, cacheUrl: 'http://localhost:5173/api/cache/ford-mustang-mach-e-2022' });
    const mit = (aenderung: Json, env: Record<string, string> = ENV) => ausfuehren('Eingabe prüfen', { eingabe: { body: { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', fahrzeug: FAHRZEUG, ...aenderung } }, env })[0];
    expect(mit({}, {}).fehler).toContain('GEMINI_API_KEY');
    expect(mit({ callbackUrl: 'http://evil.example/api/callback' }).fehler).toContain('localhost');
    expect(mit({ fahrzeug: { make: '', model: '', modelYear: 0 } }).fehler).toContain('Hersteller');
  });

  it('nimmt die neuesten 50 nach Datum und bereitet den Zwischenspeicher vor', () => {
    const results = Array.from({ length: 60 }, (_, i) => roh(1000 + i, (i % 28) + 1));
    const [r] = ausfuehren('Abruf auswerten', { eingabe: { results }, knoten: { 'Eingabe prüfen': eingabeOk() } });
    expect(r.live).toBe(true);
    expect(r.beschwerden).toHaveLength(50);
    expect(r.cacheBody.beschwerden).toHaveLength(50);
  });

  it('technischer Fehler führt zum Zwischenspeicher, unbekanntes Fahrzeug (leere Liste) ist ein Fehler', () => {
    const [f] = ausfuehren('Abruf auswerten', { eingabe: { error: { description: 'connect ECONNREFUSED' } }, knoten: { 'Eingabe prüfen': eingabeOk() } });
    expect(f).toMatchObject({ live: false, nachCache: true });
    for (const text of ['400 - "{\\"count\\":0,\\"results\\":[]}"', '400 - {"count":0,"results":[]}']) {
      const [u] = ausfuehren('Abruf auswerten', { eingabe: { error: { description: text } }, knoten: { 'Eingabe prüfen': eingabeOk() } });
      expect(u.nachCache).toBeUndefined();
      expect(u.fehler).toContain('keine Beschwerden');
    }
  });

  it('ohne Zwischenspeicher meldet der Cache-Knoten den Grund, mit Zwischenspeicher übernimmt er den Abruf', () => {
    const vorher = { live: false, nachCache: true, runId: 'lauf-abc12345', callbackUrl: 'x', grund: 'ECONNREFUSED' };
    expect(ausfuehren('Cache auswerten', { eingabe: { fehler: 'Kein Zwischenspeicher' }, knoten: { 'Abruf auswerten': vorher } })[0].fehler).toContain('ECONNREFUSED');
    const cache = { abgerufenAm: '2026-11-01T08:00:00.000Z', beschwerden: [{ odiNumber: 1, text: 't', eingegangen: '2026-01-01' }] };
    const [c] = ausfuehren('Cache auswerten', { eingabe: cache, knoten: { 'Abruf auswerten': vorher } });
    expect(c).toMatchObject({ ok: true, abgerufenAm: '2026-11-01T08:00:00.000Z' });
    const [b] = ausfuehren('Beschwerden bereit', { eingabe: {}, knoten: { 'Cache auswerten': c, 'Abruf auswerten': vorher } });
    expect(b.quelle).toEqual({ art: 'cache', abgerufenAm: '2026-11-01T08:00:00.000Z' });
  });
});

describe('Einordnung, Nachfrage, Gruppierung, Bündel und Bericht', () => {
  const beschwerden = Array.from({ length: 23 }, (_, i) => ({ odiNumber: 100 + i, text: `Text ${i}`, eingegangen: '2026-01-01', vorfall: null, komponenten: '', unfall: i === 0, feuer: false, verletzte: 0, tote: 0 }));
  const bereit = { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', beschwerden, quelle: { art: 'live', abgerufenAm: '2026-11-09T10:00:00.000Z' } };
  const pakete = [beschwerden.slice(0, 10), beschwerden.slice(10, 20), beschwerden.slice(20)];
  const knotenPakete = { 'Beschwerden bereit': bereit, 'Pakete bilden': [{}, {}, {}] };

  const eintrag = (b: { odiNumber: number }, i: number, extra: Json = {}) => ({ nr: i + 1, bedienproblem: true, kategorie: 'Anzeige fällt aus oder ist unlesbar', label: `Anzeige fällt aus ${b.odiNumber % 2}`, kurzfassung: 'k', begruendung: 'b', ...extra });
  const antwort = (paket: { odiNumber: number }[], aendere: (e: Json, i: number) => Json | null = (e) => e) => ({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ einordnungen: paket.map((b, i) => aendere(eintrag(b, i), i)).filter(Boolean) }) }] } }],
  });
  const auswerten = (antworten: Json[]) => ausfuehren('Einordnung auswerten', { alle: antworten, knoten: knotenPakete })[0];
  const vollstaendig = (teil: Json, nachfragen: Json[] = []) =>
    ausfuehren('Einordnung vollständig', { alle: nachfragen.length ? nachfragen : [teil], knoten: { ...knotenPakete, 'Einordnung auswerten': teil, 'Nachfrage vorbereiten': nachfragen.map(() => ({})) } })[0];

  it('bildet Pakete zu zehn: Genau so viele Einträge im Schema, die Nummern im Text', () => {
    const p = ausfuehren('Pakete bilden', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit } });
    expect(p.map((x) => x.von)).toEqual([3, 3, 3]);
    const text = p[0].anfrage.contents[0].parts[0].text as string;
    expect(text.match(/--- BESCHWERDE Nr\./g)).toHaveLength(10);
    expect(text).not.toContain('odiNumber');
    const schema = p[2].anfrage.generationConfig.responseFormat.text.schema.properties.einordnungen;
    expect([schema.minItems, schema.maxItems]).toEqual([3, 3]);
  });

  it('übernimmt gültige Antworten ohne Nachfrage', () => {
    const teil = auswerten(pakete.map((p) => antwort(p)));
    expect(teil).toMatchObject({ ok: true, teilweise: false });
    const v = vollstaendig(teil);
    expect(v).toMatchObject({ ok: true, anzahlBedienprobleme: 23, nachgefragt: 0 });
    expect(v.meldung.ereignisse).toEqual([{ schritt: 'einordnung', status: 'fertig' }, { schritt: 'buendelung', status: 'laeuft' }]);
  });

  it('fragt ausgelassene Beschwerden gezielt nach und setzt die Einordnung vollständig zusammen', () => {
    const luecke = pakete.map((p, i) => antwort(p, (e, k) => (i === 1 && k === 4 ? null : e)));
    const teil = auswerten(luecke);
    expect(teil).toMatchObject({ ok: true, teilweise: true });
    expect(teil.fehlend.map((b: Json) => b.odiNumber)).toEqual([114]);
    const nachfrage = ausfuehren('Nachfrage vorbereiten', { eingabe: {}, knoten: { 'Einordnung auswerten': teil } });
    expect(nachfrage).toHaveLength(1);
    expect(nachfrage[0].anfrage.contents[0].parts[0].text).toContain('--- BESCHWERDE Nr. 1 ---\nText 14\n');
    expect(nachfrage[0].anfrage.contents[0].parts[0].text).not.toContain('Text 13');
    const v = vollstaendig(teil, [antwort([{ odiNumber: 114 }])]);
    expect(v).toMatchObject({ ok: true, nachgefragt: 1, anzahlBedienprobleme: 23 });
    expect(v.einordnungen.map((e: Json) => e.odiNumber)).toEqual(beschwerden.map((b) => b.odiNumber));
  });

  it('ein ausgefallener Gemini-Aufruf schickt das ganze Paket in die zweite Runde, statt den Lauf abzubrechen', () => {
    const teil = auswerten([{ error: { message: 'This model is currently experiencing high demand.' } }, antwort(pakete[1]), antwort(pakete[2])]);
    expect(teil).toMatchObject({ ok: true, teilweise: true });
    expect(teil.fehlend.map((x: Json) => x.odiNumber)).toEqual(beschwerden.slice(0, 10).map((x) => x.odiNumber));
    expect(teil.einordnungen).toHaveLength(13);
    const v = vollstaendig(teil, [{ error: { message: 'immer noch überlastet' } }]);
    expect(v.ok).toBe(false);
    expect(v.fehler).toContain('Auch die zweite Runde war nicht erfolgreich');
  });

  it('fehlt eine Beschwerde auch nach der Nachfrage, ist das ein Fehler', () => {
    const teil = auswerten(pakete.map((p, i) => antwort(p, (e, k) => (i === 1 && k === 4 ? null : e))));
    const v = vollstaendig(teil, [antwort([], () => null)]);
    expect(v.ok).toBe(false);
    expect(v.meldung.fehler.schritt).toBe('einordnung');
  });

  it('eine nicht eindeutige Antwort (erfundene Kategorie) bricht ab, statt zu raten, und nennt erwartet und geliefert', () => {
    const e = auswerten([antwort(pakete[0]), antwort(pakete[1], (x) => ({ ...x, kategorie: 'Erfunden' })), antwort(pakete[2])]);
    expect(e.ok).toBe(false);
    expect(e.fehler).toContain('Paket 2 von 3');
    expect(e.fehler).toContain('Erwartet: 110');
    expect(e.meldung.fehler.schritt).toBe('einordnung');
  });

  describe('Gruppierung und Bündel', () => {
    const teil = () => auswerten(pakete.map((p) => antwort(p)));
    const ein = () => vollstaendig(teil());
    const gruppierung = (gruppen: Json[]) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ gruppen }) }] } }] });
    // Die Gruppierung läuft über die laufende Nr. 1 bis 23, nicht über die NHTSA-Nummern
    const alle = beschwerden.map((_, i) => i + 1);
    const buendeln = (antwortGemini: Json) => ausfuehren('Bündeln', { eingabe: antwortGemini, knoten: { 'Beschwerden bereit': bereit, 'Einordnung vollständig': ein() } })[0];

    it('bereitet die Anfrage mit allen Bedienproblemen vor', () => {
      const g = ausfuehren('Gruppierung vorbereiten', { eingabe: {}, knoten: { 'Einordnung vollständig': ein() } })[0];
      expect(g.bedienprobleme).toBe(23);
      expect(g.anfrage.contents[0].parts[0].text).toContain('Es sind 23 Beschwerden');
      expect(g.anfrage.generationConfig.responseFormat.text.schema.properties.gruppen).toBeDefined();
    });

    it('bildet Bündel aus den Gruppen der KI und zählt Unfälle aus den NHTSA-Feldern', () => {
      const b = buendeln(gruppierung([{ label: 'Anzeige fällt aus', odiNummern: alle }]));
      expect(b.ok).toBe(true);
      expect(b.buendel).toHaveLength(1);
      expect(b.buendel[0]).toMatchObject({ anzahl: 23, mitUnfall: 1, label: 'Anzeige fällt aus' });
      expect(b.meldung.ereignisse).toEqual([{ schritt: 'buendelung', status: 'fertig' }, { schritt: 'freigabe', status: 'laeuft' }]);
    });

    it('fehlt eine Beschwerde in der Gruppierung oder steht sie doppelt, ist das ein Fehler', () => {
      const fehlt = buendeln(gruppierung([{ label: 'A', odiNummern: alle.slice(1) }]));
      expect(fehlt.ok).toBe(false);
      expect(fehlt.fehler).toContain('fehlt in der Gruppierung');
      const doppelt = buendeln(gruppierung([{ label: 'A', odiNummern: alle }, { label: 'B', odiNummern: [1] }]));
      expect(doppelt.ok).toBe(false);
      expect(doppelt.meldung.fehler.schritt).toBe('buendelung');
    });
  });

  it('der Bericht verlangt die vollständige Freigabe und protokolliert die Korrektur', () => {
    const e = vollstaendig(auswerten(pakete.map((p) => antwort(p))));
    const g = { candidates: [{ content: { parts: [{ text: JSON.stringify({ gruppen: [{ label: 'Anzeige fällt aus', odiNummern: beschwerden.map((_, i) => i + 1) }] }) }] } }] };
    const b = ausfuehren('Bündeln', { eingabe: g, knoten: { 'Beschwerden bereit': bereit, 'Einordnung vollständig': e } })[0];
    const knotenMap = { 'Eingabe prüfen': eingabeOk(), 'Beschwerden bereit': bereit, 'Einordnung vollständig': e, Bündeln: b };
    const ohne = ausfuehren('Bericht erstellen', { eingabe: { body: { entscheidungen: [] } }, knoten: knotenMap, env: { PROTOKOLL_ORDNER: 'C:/p' } })[0];
    expect(ohne.ok).toBe(false);
    expect(ohne.meldung.fehler.schritt).toBe('freigabe');
    const mit = ausfuehren('Bericht erstellen', { eingabe: { body: { entscheidungen: [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt', kategorie: 'Sonstiges Bedienproblem' }] } }, knoten: knotenMap, env: { PROTOKOLL_ORDNER: 'C:/p' } })[0];
    expect(mit.ok).toBe(true);
    expect(mit.protokoll.zusammenfassung.kategorieGeaendert).toBe(1);
    expect(mit.protokollPfad).toBe('C:/p/protokoll-lauf-abc12345.json');
    expect(mit.berichtPfad).toBe('C:/p/bericht-lauf-abc12345.html');
    expect(Buffer.from(mit.berichtBase64, 'base64').toString('utf-8')).toContain('von der Ingenieurin geändert');
    expect(mit.meldung.ereignisse.map((x: Json) => x.schritt)).toEqual(['freigabe', 'bericht']);
  });
});
