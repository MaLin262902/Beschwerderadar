import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUSSERHALB, NEUES_FELD, STANDARD_PROBLEMFELDER as F } from './radar';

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
const eingabeMit = (zusatz: Json = {}, env: Record<string, string> = ENV) =>
  ausfuehren('Eingabe prüfen', { eingabe: { body: { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', fahrzeug: FAHRZEUG, ...zusatz } }, env })[0];
const eingabeOk = () => eingabeMit();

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

  it('Gemini-Aufrufe laufen je Paket in einer Schleife mit Fortschrittsmeldung davor', () => {
    const ziele = (von: string, ausgang: number) => (workflow.connections[von]?.main[ausgang] ?? []).map((z) => z.node);
    expect(ziele('Pakete einzeln abfragen', 1)).toEqual(['Melden: Paket']);
    expect(ziele('Melden: Paket', 0)).toEqual(['Pause vor Einordnung']);
    expect(ziele('Pause vor Einordnung', 0)).toEqual(['Gemini: Einordnung']);
    expect(ziele('Gemini: Einordnung', 0)).toEqual(['Pakete einzeln abfragen']);
    expect(ziele('Problem-Blöcke einzeln abfragen', 1)).toEqual(['Melden: Block']);
    expect(ziele('Melden: Block', 0)).toEqual(['Pause vor Zusammenfassung']);
    expect(ziele('Pause vor Zusammenfassung', 0)).toEqual(['Gemini: Zusammenfassung']);
    expect(ziele('Gemini: Zusammenfassung', 0)).toEqual(['Problem-Blöcke einzeln abfragen']);
  });
});

describe('Eingabe und Abruf', () => {
  it('prüft Eingabe, Schlüssel, Rückmelde-Adresse und Einstellungen', () => {
    expect(eingabeOk()).toMatchObject({ ok: true, cacheUrl: 'http://localhost:5173/api/cache/ford-mustang-mach-e-2022', einstellungen: { anzahl: 50, problemfelder: F } });
    expect(eingabeMit({ einstellungen: { anzahl: 100, problemfelder: ['Eigenes Feld'] } }).einstellungen).toEqual({ anzahl: 100, problemfelder: ['Eigenes Feld'] });
    expect(eingabeMit({}, {}).fehler).toContain('GEMINI_API_KEY');
    expect(eingabeMit({ callbackUrl: 'http://evil.example/api/callback' }).fehler).toContain('localhost');
    expect(eingabeMit({ fahrzeug: { make: '', model: '', modelYear: 0 } }).fehler).toContain('Hersteller');
    expect(eingabeMit({ einstellungen: { anzahl: 5000 } }).fehler).toContain('Menge');
    expect(eingabeMit({ einstellungen: { problemfelder: Array.from({ length: 11 }, (_, i) => `Feld Nummer ${i}`) } }).fehler).toContain('Höchstens');
  });

  it('nimmt die neuesten nach Datum, so viele wie eingestellt, und speichert im Zwischenspeicher alle', () => {
    const results = Array.from({ length: 60 }, (_, i) => roh(1000 + i, (i % 28) + 1));
    const [r] = ausfuehren('Abruf auswerten', { eingabe: { results }, knoten: { 'Eingabe prüfen': eingabeOk() } });
    expect(r.live).toBe(true);
    expect(r.beschwerden).toHaveLength(50);
    expect(r.cacheBody.beschwerden).toHaveLength(60);
    const [kleiner] = ausfuehren('Abruf auswerten', { eingabe: { results }, knoten: { 'Eingabe prüfen': eingabeMit({ einstellungen: { anzahl: 25 } }) } });
    expect(kleiner.beschwerden).toHaveLength(25);
  });

  it('wählt Beschwerden aus dem Zeitraum, die neuesten zuerst, und meldet einen leeren Zeitraum', () => {
    const results = Array.from({ length: 28 }, (_, i) => roh(2000 + i, i + 1));
    const mit = (zeit: Json) => ausfuehren('Abruf auswerten', { eingabe: { results }, knoten: { 'Eingabe prüfen': eingabeMit({ einstellungen: { anzahl: 10, ...zeit } }) } })[0];
    const r = mit({ von: '2026-01-10', bis: '2026-01-15' });
    expect(r.beschwerden.map((b: Json) => b.eingegangen)).toEqual(['2026-01-15', '2026-01-14', '2026-01-13', '2026-01-12', '2026-01-11', '2026-01-10']);
    expect(r.cacheBody.beschwerden).toHaveLength(28);
    const leer = mit({ von: '2027-01-01' });
    expect(leer.fehler).toContain('Im gewählten Zeitraum');
    expect(leer.fehler).toContain('insgesamt 28');
    expect(eingabeMit({ einstellungen: { von: '2026-02-01', bis: '2026-01-01' } }).fehler).toContain('Zeitraum');
    expect(eingabeMit({ einstellungen: { von: '2026-01-10' } }).meldung.verlauf[0].text).toContain('Zeitraum 2026-01-10 bis heute');
  });

  it('technischer Fehler führt zum Zwischenspeicher, unbekanntes Fahrzeug (leere Liste) ist ein Fehler', () => {
    const [f] = ausfuehren('Abruf auswerten', { eingabe: { error: { description: 'connect ECONNREFUSED' } }, knoten: { 'Eingabe prüfen': eingabeOk() } });
    expect(f).toMatchObject({ live: false, nachCache: true, einstellungen: { anzahl: 50 } });
    for (const text of ['400 - "{\\"count\\":0,\\"results\\":[]}"', '400 - {"count":0,"results":[]}']) {
      const [u] = ausfuehren('Abruf auswerten', { eingabe: { error: { description: text } }, knoten: { 'Eingabe prüfen': eingabeOk() } });
      expect(u.nachCache).toBeUndefined();
      expect(u.fehler).toContain('keine Beschwerden');
    }
  });

  it('ohne Zwischenspeicher meldet der Cache-Knoten den Grund, mit Zwischenspeicher übernimmt er den Abruf', () => {
    const vorher = { live: false, nachCache: true, runId: 'lauf-abc12345', callbackUrl: 'x', grund: 'ECONNREFUSED', einstellungen: { anzahl: 1, problemfelder: F } };
    expect(ausfuehren('Cache auswerten', { eingabe: { fehler: 'Kein Zwischenspeicher' }, knoten: { 'Abruf auswerten': vorher } })[0].fehler).toContain('ECONNREFUSED');
    const cache = { abgerufenAm: '2026-11-01T08:00:00.000Z', beschwerden: [{ odiNumber: 1, text: 't', eingegangen: '2026-01-01' }] };
    const ausserhalb = ausfuehren('Cache auswerten', { eingabe: cache, knoten: { 'Abruf auswerten': { ...vorher, einstellungen: { anzahl: 1, problemfelder: F, von: '2027-01-01' } } } })[0];
    expect(ausserhalb.fehler).toContain('Zeitraum');
    const [c] = ausfuehren('Cache auswerten', { eingabe: cache, knoten: { 'Abruf auswerten': vorher } });
    expect(c).toMatchObject({ ok: true, abgerufenAm: '2026-11-01T08:00:00.000Z' });
    const [b] = ausfuehren('Beschwerden bereit', { eingabe: {}, knoten: { 'Cache auswerten': c, 'Abruf auswerten': vorher, 'Eingabe prüfen': eingabeOk() } });
    expect(b.quelle).toEqual({ art: 'cache', abgerufenAm: '2026-11-01T08:00:00.000Z' });
    expect(b.meldung.verlauf[0].text).toContain('Zwischenspeicher');
  });

  it('wertet die Rückrufe aus und kommt bei einem Ausfall der Schnittstelle ohne sie weiter', () => {
    const bereit = { runId: 'lauf-abc12345', callbackUrl: 'x' };
    const ok = ausfuehren('Rückrufe auswerten', { eingabe: { results: [{ NHTSACampaignNumber: '22V844000', ReportReceivedDate: '15/11/2022', Component: 'LIGHTS', Summary: 'Rücklicht fällt aus.' }] }, knoten: { 'Beschwerden bereit': bereit } })[0];
    expect(ok).toMatchObject({ rueckrufeStatus: 'ok', rueckrufe: [{ kampagne: '22V844000' }] });
    expect(ok.meldung.daten.rueckrufe).toHaveLength(1);
    const aus = ausfuehren('Rückrufe auswerten', { eingabe: { error: { message: 'timeout' } }, knoten: { 'Beschwerden bereit': bereit } })[0];
    expect(aus).toMatchObject({ ok: true, rueckrufeStatus: 'fehler', rueckrufe: [] });
  });
});

describe('Einordnung, Nachfrage, Gruppierung, Probleme und Bericht', () => {
  const beschwerden = Array.from({ length: 23 }, (_, i) => ({ odiNumber: 100 + i, text: `Text ${i}`, eingegangen: '2026-01-01', vorfall: null, komponenten: '', unfall: i === 0, feuer: false, verletzte: 0, tote: 0 }));
  const bereit = { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', beschwerden, quelle: { art: 'live', abgerufenAm: '2026-11-09T10:00:00.000Z' } };
  const pakete = [beschwerden.slice(0, 10), beschwerden.slice(10, 20), beschwerden.slice(20)];
  const knotenPakete = { 'Eingabe prüfen': eingabeOk(), 'Beschwerden bereit': bereit, 'Pakete bilden': [{ anfrage: { contents: [{ parts: [{ text: 'Frage' }] }] } }, {}, {}] };

  const eintrag = (b: { odiNumber: number }, i: number, extra: Json = {}) => ({ nr: i + 1, bedienproblem: true, kategorie: F[0], neuesFeld: '', label: `Anzeige fällt aus ${b.odiNumber % 2}`, kurzfassung: 'k', begruendung: 'b', ...extra });
  const antwort = (paket: { odiNumber: number }[], aendere: (e: Json, i: number) => Json | null = (e) => e) => ({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ einordnungen: paket.map((b, i) => aendere(eintrag(b, i), i)).filter(Boolean) }) }] } }],
  });
  const auswerten = (antworten: Json[]) => ausfuehren('Einordnung auswerten', { alle: antworten, knoten: knotenPakete })[0];
  const vollstaendig = (teil: Json, nachfragen: Json[] = []) =>
    ausfuehren('Einordnung vollständig', { alle: nachfragen.length ? nachfragen : [teil], knoten: { ...knotenPakete, 'Einordnung auswerten': teil, 'Nachfrage vorbereiten': nachfragen.map(() => ({})) } })[0];

  it('bildet Pakete zu zehn mit Fortschrittsmeldung: Genau so viele Einträge im Schema, die Nummern im Text', () => {
    const p = ausfuehren('Pakete bilden', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit, 'Eingabe prüfen': eingabeOk() } });
    expect(p.map((x) => x.von)).toEqual([3, 3, 3]);
    expect(p[1].meldung.verlauf[0].text).toBe('Gemini ordnet Paket 2 von 3 ein (10 Beschwerden).');
    expect(p[1].callbackUrl).toBe('http://localhost:5173/api/callback');
    expect(p[1].pause).toBe(0); // kleiner Lauf: keine Pause nötig
    const text = p[0].anfrage.contents[0].parts[0].text as string;
    expect(text.match(/--- BESCHWERDE Nr\./g)).toHaveLength(10);
    expect(text).not.toContain('odiNumber');
    const schema = p[2].anfrage.generationConfig.responseFormat.text.schema.properties.einordnungen;
    expect([schema.minItems, schema.maxItems]).toEqual([3, 3]);
  });

  it('große Läufe pausieren vor jedem Aufruf, damit die Minutengrenze der kostenlosen Stufe hält', () => {
    const viele = { ...bereit, beschwerden: Array.from({ length: 300 }, (_, i) => ({ ...beschwerden[0], odiNumber: 5000 + i })) };
    const p = ausfuehren('Pakete bilden', { eingabe: {}, knoten: { 'Beschwerden bereit': viele, 'Eingabe prüfen': eingabeOk() } });
    expect(p).toHaveLength(30);
    expect(p.every((x) => x.pause === 3)).toBe(true);
    expect(knoten('Pause vor Einordnung').parameters).toMatchObject({ resume: 'timeInterval', unit: 'seconds' });
  });

  it('die Anfrage enthält Zuständigkeit, die gewählten Problemfelder und den Vorschlag nur, solange Platz ist', () => {
    const mit = (felder: string[]) =>
      ausfuehren('Pakete bilden', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit, 'Eingabe prüfen': eingabeMit({ einstellungen: { problemfelder: felder } }) } })[0].anfrage;
    const a = mit(['Display schwarz', 'Warnung fehlt']);
    const text = a.contents[0].parts[0].text as string;
    expect(text).toContain('Cockpit- und HMI-Design');
    expect(text).toContain('Lenkstockhebel');
    expect(text).toContain('- Display schwarz\n- Warnung fehlt\n');
    expect(a.generationConfig.responseFormat.text.schema.properties.einordnungen.items.properties.kategorie.enum).toEqual(['Display schwarz', 'Warnung fehlt', NEUES_FELD, AUSSERHALB]);
    const zehn = mit(Array.from({ length: 10 }, (_, i) => `Feld Nummer ${i}`));
    expect(zehn.generationConfig.responseFormat.text.schema.properties.einordnungen.items.properties.kategorie.enum).not.toContain(NEUES_FELD);
  });

  it('übernimmt gültige Antworten ohne Nachfrage', () => {
    const teil = auswerten(pakete.map((p) => antwort(p)));
    expect(teil).toMatchObject({ ok: true, teilweise: false });
    const v = vollstaendig(teil);
    expect(v).toMatchObject({ ok: true, anzahlBedienprobleme: 23, nachgefragt: 0 });
    expect(v.meldung.ereignisse).toEqual([{ schritt: 'einordnung', status: 'fertig' }, { schritt: 'buendelung', status: 'laeuft' }]);
    // Das Systemfenster bekommt Anfrage und Antwort als aufklappbares Detail
    expect(v.meldung.verlauf[0].text).toContain('23 im Bereich Cockpit und HMI, 0 außerhalb');
    expect(v.meldung.verlauf[0].detail.map((d: Json) => d.titel)).toEqual(['Anfrage an Gemini', 'Antwort von Gemini']);
  });

  it('Beschwerden außerhalb des Bereichs und Vorschläge der KI für neue Problemfelder werden übernommen', () => {
    const teil = auswerten(
      pakete.map((p, i) =>
        antwort(p, (e, k) => (i === 0 && k === 0 ? { ...e, bedienproblem: false, kategorie: AUSSERHALB, label: 'Tür klemmt' } : i === 0 && k === 1 ? { ...e, kategorie: NEUES_FELD, neuesFeld: 'Rückfahrkamera' } : e)),
      ),
    );
    expect(teil.ok).toBe(true);
    const v = vollstaendig(teil);
    expect(v.anzahlBedienprobleme).toBe(22);
    expect(v.einordnungen[1]).toMatchObject({ kategorie: 'Rückfahrkamera', vonKi: true });
    expect(v.meldung.verlauf.map((z: Json) => z.text).join(' ')).toContain('Rückfahrkamera');
  });

  it('fragt ausgelassene Beschwerden gezielt nach und setzt die Einordnung vollständig zusammen', () => {
    const luecke = pakete.map((p, i) => antwort(p, (e, k) => (i === 1 && k === 4 ? null : e)));
    const teil = auswerten(luecke);
    expect(teil).toMatchObject({ ok: true, teilweise: true });
    expect(teil.fehlend.map((b: Json) => b.odiNumber)).toEqual([114]);
    const nachfrage = ausfuehren('Nachfrage vorbereiten', { eingabe: {}, knoten: { 'Einordnung auswerten': teil, 'Eingabe prüfen': eingabeOk() } });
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

  it('eine nicht eindeutige Antwort (erfundenes Problemfeld) bricht ab, statt zu raten, und nennt erwartet', () => {
    const e = auswerten([antwort(pakete[0]), antwort(pakete[1], (x) => ({ ...x, kategorie: 'Erfunden' })), antwort(pakete[2])]);
    expect(e.ok).toBe(false);
    expect(e.fehler).toContain('Paket 2 von 3');
    expect(e.fehler).toContain('Erwartet: 110');
    expect(e.meldung.fehler.schritt).toBe('einordnung');
  });

  describe('Gruppierung, Probleme, Aufbereitung', () => {
    const teil = () => auswerten(pakete.map((p) => antwort(p, (e, k) => (k === 9 ? { ...e, bedienproblem: false, kategorie: AUSSERHALB, label: 'Tür klemmt' } : e))));
    const ein = () => vollstaendig(teil());
    const gruppierung = (gruppen: Json[]) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ gruppen }) }] } }] });
    // Zwei Beschwerden (die letzte jedes vollen Pakets) liegen außerhalb: Die Gruppierung läuft über die laufende Nr. 1 bis n der übrigen
    const imBereich = () => beschwerden.length - 2;
    const alle = () => Array.from({ length: imBereich() }, (_, i) => i + 1);
    const grundKnoten = () => ({ 'Beschwerden bereit': bereit, 'Einordnung vollständig': ein(), 'Eingabe prüfen': eingabeOk() });
    const buendeln = (antwortGemini: Json) =>
      ausfuehren('Probleme bilden', { eingabe: antwortGemini, knoten: { ...grundKnoten(), 'Gruppierung vorbereiten': ausfuehren('Gruppierung vorbereiten', { eingabe: {}, knoten: grundKnoten() })[0] } })[0];

    it('bereitet die Anfrage mit allen Beschwerden im Bereich vor', () => {
      const g = ausfuehren('Gruppierung vorbereiten', { eingabe: {}, knoten: grundKnoten() })[0];
      expect(g.bedienprobleme).toBe(imBereich());
      expect(g.anfrage.contents[0].parts[0].text).toContain(`Es sind ${imBereich()} Beschwerden`);
      expect(g.anfrage.generationConfig.responseFormat.text.schema.properties.gruppen).toBeDefined();
    });

    it('bildet Probleme aus den Gruppen der KI, zählt Unfälle aus den NHTSA-Feldern und hebt die Ausgeschlossenen auf', () => {
      const b = buendeln(gruppierung([{ label: 'Anzeige fällt aus', odiNummern: alle() }]));
      expect(b.ok).toBe(true);
      expect(b.buendel).toHaveLength(1);
      expect(b.buendel[0]).toMatchObject({ anzahl: imBereich(), mitUnfall: 1, label: 'Anzeige fällt aus' });
      expect(b.ausgeschlossen.map((a: Json) => a.label)).toEqual(['Tür klemmt', 'Tür klemmt']);
      expect(b.meldung.ereignisse).toEqual([{ schritt: 'buendelung', status: 'fertig' }, { schritt: 'aufbereitung', status: 'laeuft' }]);
      expect(b.meldung.daten.ausgeschlossen).toHaveLength(2);
      expect(b.meldung.verlauf[0].detail).toBeDefined();
    });

    it('fehlt eine Beschwerde in der Gruppierung oder steht sie doppelt, ist das ein Fehler', () => {
      const fehlt = buendeln(gruppierung([{ label: 'A', odiNummern: alle().slice(1) }]));
      expect(fehlt.ok).toBe(false);
      expect(fehlt.fehler).toContain('fehlt in der Gruppierung');
      const doppelt = buendeln(gruppierung([{ label: 'A', odiNummern: alle() }, { label: 'B', odiNummern: [1] }]));
      expect(doppelt.ok).toBe(false);
      expect(doppelt.meldung.fehler.schritt).toBe('buendelung');
    });

    it('ohne Beschwerde im Bereich gibt es keine Probleme, keine Aufbereitung und keine Freigabe', () => {
      const alleAusserhalb = auswerten(pakete.map((p) => antwort(p, (e) => ({ ...e, bedienproblem: false, kategorie: AUSSERHALB }))));
      const e = vollstaendig(alleAusserhalb);
      const b = ausfuehren('Probleme bilden', { eingabe: {}, knoten: { 'Beschwerden bereit': bereit, 'Einordnung vollständig': e, 'Eingabe prüfen': eingabeOk() } })[0];
      expect(b).toMatchObject({ ok: true, hatBuendel: false });
      expect(b.ausgeschlossen).toHaveLength(23);
      expect(b.meldung.ereignisse.map((x: Json) => x.status)).toEqual(['fertig', 'uebersprungen', 'uebersprungen']);
    });

    describe('Aufbereitung', () => {
      const buendelErgebnis = () => buendeln(gruppierung([{ label: 'Anzeige fällt aus', odiNummern: alle().slice(0, 12) }, { label: 'Warnung fehlt', odiNummern: alle().slice(12) }]));
      const rueck = { rueckrufe: [{ kampagne: '22V111000', komponente: 'LIGHTS', zusammenfassung: 'Rücklicht fällt aus.', url: 'u', datum: '', folge: '', betroffeneFahrzeuge: null }] };
      const knotenAufb = () => ({ 'Probleme bilden': buendelErgebnis(), 'Rückrufe auswerten': rueck, 'Beschwerden bereit': bereit });
      const geminiAntwort = (buendel: Json[]) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ buendel }) }] } }] });
      const gut = (nr: number, extra: Json = {}) => ({ nr, saetze: [{ text: 'Das Display fällt aus.', quellen: [1, 2] }, { text: 'Es bleibt dunkel.', quellen: [3] }, { text: 'Neustart hilft nicht.', quellen: [1] }], rueckrufe: [], ...extra });

      it('bildet je vier Probleme einen Block mit Fortschrittsmeldung und bietet die Rückrufe an', () => {
        const bloecke = ausfuehren('Aufbereitung vorbereiten', { eingabe: {}, knoten: knotenAufb() });
        expect(bloecke).toHaveLength(1);
        expect(bloecke[0].meldung.verlauf[0].text).toBe('Gemini fasst Probleme zusammen: Block 1 von 1 (2 Probleme).');
        const text = bloecke[0].anfrage.contents[0].parts[0].text as string;
        expect(text).toContain('RÜCKRUFE DES FAHRZEUGS:\n- Nr. 1 | LIGHTS | Rücklicht fällt aus.');
        expect(text).toContain('[1] Text 0');
      });

      it('übernimmt Zusammenfassungen mit Quellen als NHTSA-Nummern und verwirft erfundene Rückrufe', () => {
        const vor = ausfuehren('Aufbereitung vorbereiten', { eingabe: {}, knoten: knotenAufb() });
        const a = ausfuehren('Aufbereitung auswerten', {
          alle: [geminiAntwort([gut(1, { rueckrufe: [{ nr: 1, grund: 'Gleiche Komponente.' }, { nr: 9, grund: 'Erfunden.' }] }), gut(2)])],
          knoten: { ...knotenAufb(), 'Aufbereitung vorbereiten': vor },
        })[0];
        expect(a.ok).toBe(true);
        expect(a.buendel).toHaveLength(2);
        expect(a.buendel[0].zusammenfassung[0]).toMatchObject({ text: 'Das Display fällt aus.' });
        expect(a.buendel[0].zusammenfassung[0].quellen.every((n: number) => beschwerden.some((b) => b.odiNumber === n))).toBe(true);
        expect(a.buendel[0].rueckrufe).toEqual([{ kampagne: '22V111000', grund: 'Gleiche Komponente.' }]);
        expect(a.meldung.ereignisse).toEqual([{ schritt: 'aufbereitung', status: 'fertig' }, { schritt: 'freigabe', status: 'laeuft' }]);
        expect(a.meldung.verlauf.map((z: Json) => z.text).join(' ')).toContain('1 Rückruf-Vorschläge verworfen');
      });

      it('eine unbrauchbare Antwort bricht den Lauf nicht ab: Das Problem bleibt ohne Zusammenfassung', () => {
        const vor = ausfuehren('Aufbereitung vorbereiten', { eingabe: {}, knoten: knotenAufb() });
        const kaputt = ausfuehren('Aufbereitung auswerten', { alle: [geminiAntwort([gut(1, { saetze: [{ text: 'x', quellen: [99] }] }), gut(2)])], knoten: { ...knotenAufb(), 'Aufbereitung vorbereiten': vor } })[0];
        expect(kaputt.ok).toBe(true);
        expect(kaputt.buendel[0].zusammenfassung).toBeNull();
        expect(kaputt.buendel[1].zusammenfassung).not.toBeNull();
        expect(kaputt.meldung.verlauf.map((z: Json) => z.text).join(' ')).toContain('1 Probleme ohne Zusammenfassung');
        const ausfall = ausfuehren('Aufbereitung auswerten', { alle: [{ error: { message: 'überlastet' } }], knoten: { ...knotenAufb(), 'Aufbereitung vorbereiten': vor } })[0];
        expect(ausfall.ok).toBe(true);
        expect(ausfall.buendel.every((b: Json) => b.zusammenfassung === null)).toBe(true);
      });

      it('der Bericht verlangt die vollständige Freigabe, protokolliert Korrektur und Zuordnung und nennt Problemfeld statt Kategorie', () => {
        const vor = ausfuehren('Aufbereitung vorbereiten', { eingabe: {}, knoten: knotenAufb() });
        const aufb = ausfuehren('Aufbereitung auswerten', { alle: [geminiAntwort([gut(1), gut(2)])], knoten: { ...knotenAufb(), 'Aufbereitung vorbereiten': vor } })[0];
        const knotenMap = { ...knotenAufb(), 'Eingabe prüfen': eingabeOk(), 'Beschwerden bereit': bereit, 'Einordnung vollständig': ein(), 'Aufbereitung auswerten': aufb };
        const ids = aufb.buendel.map((b: Json) => b.id);
        const ausg = knotenMap['Probleme bilden'].ausgeschlossen[0].odiNumber;
        const ausfuehrenBericht = (body: Json) => ausfuehren('Bericht erstellen', { eingabe: { body }, knoten: knotenMap, env: { PROTOKOLL_ORDNER: 'C:/p' } })[0];

        const ohne = ausfuehrenBericht({ entscheidungen: [] });
        expect(ohne.ok).toBe(false);
        expect(ohne.meldung.fehler.schritt).toBe('freigabe');

        const entscheidungen = [
          { buendelId: ids[0], entscheidung: 'bestaetigt', kategorie: F[5] },
          { buendelId: ids[1], entscheidung: 'verworfen' },
        ];
        const ungueltig = ausfuehrenBericht({ entscheidungen, zuordnungen: [{ odiNumber: ausg, ziel: { buendelId: ids[1] } }] });
        expect(ungueltig.ok).toBe(false);
        expect(ungueltig.fehler).toContain('Zuordnung');

        const mit = ausfuehrenBericht({ entscheidungen, zuordnungen: [{ odiNumber: ausg, ziel: { buendelId: ids[0] } }] });
        expect(mit.ok).toBe(true);
        expect(mit.protokoll.zusammenfassung).toMatchObject({ kategorieGeaendert: 1, zugeordnet: 1, ausserhalb: 2, bestaetigt: 1, verworfen: 1 });
        expect(mit.protokoll.ausgeschlossen).toHaveLength(1);
        expect(mit.protokollPfad).toBe('C:/p/protokoll-lauf-abc12345.json');
        expect(mit.berichtPfad).toBe('C:/p/bericht-lauf-abc12345.html');
        const html = Buffer.from(mit.berichtBase64, 'base64').toString('utf-8');
        expect(html).toContain('vom Nutzer geändert');
        expect(html).toContain('vom Nutzer zugeordnet');
        expect(html).toContain('Das Display fällt aus.');
        expect(html).not.toContain('Kategorie');
        expect(mit.meldung.ereignisse.map((x: Json) => x.schritt)).toEqual(['freigabe', 'bericht']);
      });
    });
  });
});
