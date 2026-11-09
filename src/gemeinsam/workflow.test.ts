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

describe('Einordnung, Bündel und Bericht', () => {
  const beschwerden = Array.from({ length: 23 }, (_, i) => ({ odiNumber: 100 + i, text: `Text ${i}`, eingegangen: '2026-01-01', vorfall: null, komponenten: '', unfall: i === 0, feuer: false, verletzte: 0, tote: 0 }));
  const bereit = { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', beschwerden, quelle: { art: 'live', abgerufenAm: '2026-11-09T10:00:00.000Z' } };

  it('bildet Pakete zu zehn und schickt die Texte als Daten mit Schema', () => {
    const pakete = ausfuehren('Pakete bilden', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit } });
    expect(pakete.map((p) => p.von)).toEqual([3, 3, 3]);
    const text = pakete[0].anfrage.contents[0].parts[0].text as string;
    expect(text.match(/--- BESCHWERDE odiNumber:/g)).toHaveLength(10);
    expect(pakete[0].anfrage.generationConfig.responseFormat.text.schema.properties.einordnungen).toBeDefined();
  });

  const antwort = (paket: typeof beschwerden, aendere: (e: Json) => Json = (e) => e) => ({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ einordnungen: paket.map((b) => aendere({ odiNumber: b.odiNumber, bedienproblem: true, kategorie: 'Anzeige fällt aus oder ist unlesbar', label: 'Anzeige fällt aus', kurzfassung: 'k', begruendung: 'b' })) }) }] } }],
  });
  const pakete = [beschwerden.slice(0, 10), beschwerden.slice(10, 20), beschwerden.slice(20)];

  it('übernimmt gültige Antworten, bündelt und meldet die Freigabe', () => {
    const [e] = ausfuehren('Einordnung auswerten', { alle: pakete.map((p) => antwort(p)), knoten: { 'Beschwerden bereit': bereit, 'Pakete bilden': [{}, {}, {}] } });
    expect(e).toMatchObject({ ok: true, anzahlBedienprobleme: 23 });
    const [b] = ausfuehren('Bündeln', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit, 'Einordnung auswerten': e } });
    expect(b.hatBuendel).toBe(true);
    expect(b.buendel[0]).toMatchObject({ anzahl: 23, mitUnfall: 1 });
    expect(b.meldung.ereignisse).toEqual([{ schritt: 'buendelung', status: 'fertig' }, { schritt: 'freigabe', status: 'laeuft' }]);
  });

  it('eine nicht eindeutige Antwort bricht ab, statt zu raten', () => {
    const kaputt = [antwort(pakete[0]), antwort(pakete[1], (e) => ({ ...e, kategorie: 'Erfunden' })), antwort(pakete[2])];
    const [e] = ausfuehren('Einordnung auswerten', { alle: kaputt, knoten: { 'Beschwerden bereit': bereit, 'Pakete bilden': [{}, {}, {}] } });
    expect(e.ok).toBe(false);
    expect(e.fehler).toContain('Paket 2 von 3');
    expect(e.meldung.fehler.schritt).toBe('einordnung');
  });

  it('der Bericht verlangt die vollständige Freigabe und protokolliert die Korrektur', () => {
    const [e] = ausfuehren('Einordnung auswerten', { alle: pakete.map((p) => antwort(p)), knoten: { 'Beschwerden bereit': bereit, 'Pakete bilden': [{}, {}, {}] } });
    const [b] = ausfuehren('Bündeln', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit, 'Einordnung auswerten': e } });
    const knotenMap = { 'Eingabe prüfen': eingabeOk(), 'Beschwerden bereit': bereit, 'Einordnung auswerten': e, Bündeln: b };
    const ohne = ausfuehren('Bericht erstellen', { eingabe: { body: { entscheidungen: [] } }, knoten: knotenMap, env: { PROTOKOLL_ORDNER: 'C:/p' } })[0];
    expect(ohne.ok).toBe(false);
    expect(ohne.meldung.fehler.schritt).toBe('freigabe');
    const mit = ausfuehren('Bericht erstellen', { eingabe: { body: { entscheidungen: [{ buendelId: 'buendel-1', entscheidung: 'bestaetigt', kategorie: 'Sonstiges Bedienproblem' }] } }, knoten: knotenMap, env: { PROTOKOLL_ORDNER: 'C:/p' } })[0];
    expect(mit.ok).toBe(true);
    expect(mit.protokoll.zusammenfassung.kategorieGeaendert).toBe(1);
    expect(mit.protokollPfad).toBe('C:/p/protokoll-lauf-abc12345.json');
    expect(Buffer.from(mit.berichtBase64, 'base64').toString('utf-8')).toContain('von der Ingenieurin geändert');
    expect(mit.meldung.ereignisse.map((x: Json) => x.schritt)).toEqual(['freigabe', 'bericht']);
  });
});
