import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Prüft den erzeugten Workflow (n8n/workflow.json) ohne n8n: Aufbau, Verbindungen und die Logik der Code-Knoten
 * mit Attrappen für `$input`, `$` und `$env`.
 */

interface N8nKnoten {
  name: string;
  type: string;
  disabled?: boolean;
  parameters: { jsCode?: string };
}
interface Workflow {
  nodes: N8nKnoten[];
  connections: Record<string, { main: ({ node: string }[] | undefined)[] }>;
}

const workflow: Workflow = JSON.parse(readFileSync(new URL('../../n8n/workflow.json', import.meta.url), 'utf-8'));
const knoten = (name: string) => {
  const k = workflow.nodes.find((n) => n.name === name);
  if (!k) throw new Error(`Knoten fehlt: ${name}`);
  return k;
};

type Json = Record<string, any>;

/** Führt den Code eines Code-Knotens mit Attrappen aus. */
function ausfuehren(name: string, opt: { eingabe?: Json; knoten?: Record<string, Json>; alle?: Json[]; env?: Record<string, string> }): Json[] {
  const code = knoten(name).parameters.jsCode as string;
  const eintraege = (opt.alle ?? [opt.eingabe ?? {}]).map((json) => ({ json }));
  const input = { first: () => eintraege[0], all: () => eintraege };
  const holen = (n: string) => {
    if (!opt.knoten?.[n]) throw new Error(`Knoten "${n}" wurde nicht ausgeführt`);
    return { first: () => ({ json: opt.knoten![n] }) };
  };
  const f = new Function('$input', '$', '$env', 'Buffer', code);
  const ergebnis = f(input, holen, opt.env ?? {}, Buffer) as { json: Json }[];
  return ergebnis.map((e) => e.json);
}

const ENV = { GEMINI_API_KEY: 'test' };
const KATALOG_IDS = ['kontrast', 'farblogik', 'lesefluss', 'gruppierung', 'blickabwendung', 'stellteile', 'ablenkung', 'reale-welt', 'akustik', 'systemstatus', 'systemgrenzen'];
const PNG = 'data:image/png;base64,' + 'A'.repeat(100);

function gueltigeEingabe(): Json {
  return { body: { runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback', bild: PNG, beschreibung: 'Cockpit-Entwurf eines Elektrofahrzeugs.', eingebaut: ['kontrast', 'akustik'] } };
}

function geminiAntwort(daten: unknown) {
  return { candidates: [{ content: { parts: [{ text: JSON.stringify(daten) }] } }] };
}

function pruefungsantwort(ueberschreibe: Record<string, Json> = {}) {
  return {
    vorgaben: KATALOG_IDS.map((id) => ({
      id,
      bewertung: 'erfuellt',
      begruendung: 'In Ordnung.',
      beleg: 'Im Bild sichtbar.',
      ...ueberschreibe[id],
    })),
    gesamteindruck: 'Insgesamt gut.',
  };
}

describe('Aufbau des Workflows', () => {
  const aktive = workflow.nodes.filter((n) => !n.disabled && n.type !== 'n8n-nodes-base.stickyNote');

  it('alle Verbindungen zeigen auf vorhandene Knoten', () => {
    const namen = new Set(workflow.nodes.map((n) => n.name));
    for (const [von, ausgaenge] of Object.entries(workflow.connections)) {
      expect(namen.has(von), `Quelle ${von}`).toBe(true);
      for (const liste of ausgaenge.main) for (const ziel of liste ?? []) expect(namen.has(ziel.node), `Ziel ${ziel.node}`).toBe(true);
    }
  });

  it('jeder aktive Knoten ist vom Webhook aus erreichbar', () => {
    const erreicht = new Set<string>(['Webhook Entwurf']);
    const offen = ['Webhook Entwurf'];
    while (offen.length) {
      const k = offen.pop()!;
      for (const liste of workflow.connections[k]?.main ?? []) {
        for (const z of liste ?? []) if (!erreicht.has(z.node)) (erreicht.add(z.node), offen.push(z.node));
      }
    }
    expect(aktive.filter((n) => !erreicht.has(n.name)).map((n) => n.name)).toEqual([]);
  });

  it('alle Code-Knoten sind gültiges JavaScript', () => {
    for (const k of workflow.nodes.filter((n) => n.type === 'n8n-nodes-base.code')) {
      expect(() => new Function('$input', '$', '$env', 'Buffer', k.parameters.jsCode as string), k.name).not.toThrow();
    }
  });

  it('enthält Webhook, Wait-Knoten für die Freigabe und den deaktivierten Ollama-Platzhalter', () => {
    expect(knoten('Webhook Entwurf').type).toBe('n8n-nodes-base.webhook');
    expect(knoten('Warten auf Freigabe').type).toBe('n8n-nodes-base.wait');
    expect(knoten('Ollama (Platzhalter, deaktiviert)').disabled).toBe(true);
  });

  it('der Prüfkatalog im Workflow kennzeichnet nur die Akustik als nicht visuell prüfbar', () => {
    const code = knoten('Eingabe prüfen').parameters.jsCode as string;
    const katalog = JSON.parse(/const KATALOG = (\[.*\]);/.exec(code)![1]) as { id: string; pruefbarkeit: string }[];
    expect(katalog.map((k) => k.id)).toEqual(KATALOG_IDS);
    expect(katalog.filter((k) => k.pruefbarkeit === 'nicht-visuell').map((k) => k.id)).toEqual(['akustik']);
  });
});

describe('Eingabe prüfen', () => {
  it('baut die Anfrage und gibt die eingebauten Fehler nie an die KI', () => {
    const [e] = ausfuehren('Eingabe prüfen', { eingabe: gueltigeEingabe(), env: ENV });
    expect(e.ok).toBe(true);
    const text = JSON.stringify(e.anfrage);
    expect(text).not.toContain('eingebaut');
    expect(text).toContain('NICHT VISUELL PRÜFBAR');
    expect(e.anfrage.generationConfig.responseFormat.text.mimeType).toBe('APPLICATION_JSON');
    expect(e.eingebaut).toEqual(['kontrast', 'akustik']);
  });

  it('meldet fehlenden Schlüssel, fremde Rückmelde-Adresse und fehlenden Screenshot verständlich', () => {
    const [ohneKey] = ausfuehren('Eingabe prüfen', { eingabe: gueltigeEingabe(), env: {} });
    expect(ohneKey.ok).toBe(false);
    expect(ohneKey.fehler).toContain('GEMINI_API_KEY');

    const fremd = gueltigeEingabe();
    fremd.body.callbackUrl = 'http://evil.example/api/callback';
    expect(ausfuehren('Eingabe prüfen', { eingabe: fremd, env: ENV })[0].fehler).toContain('localhost');

    const ohneBild = gueltigeEingabe();
    ohneBild.body.bild = '';
    expect(ausfuehren('Eingabe prüfen', { eingabe: ohneBild, env: ENV })[0].fehler).toContain('Screenshot');
  });
});

function nachEingabe(): Json {
  return ausfuehren('Eingabe prüfen', { eingabe: gueltigeEingabe(), env: ENV })[0];
}

describe('Prüfung auswerten', () => {
  it('erzwingt für die Akustik die Grundlage "beschreibung", auch wenn die KI etwas anderes behauptet', () => {
    const antwort = geminiAntwort(pruefungsantwort({ akustik: { bewertung: 'verletzt', grundlage: 'bild', box_2d: [10, 10, 100, 100] }, kontrast: { bewertung: 'verletzt', box_2d: [700, 40, 780, 700] } }));
    const [r] = ausfuehren('Prüfung auswerten', { eingabe: antwort, knoten: { 'Eingabe prüfen': nachEingabe() } });
    expect(r.ok).toBe(true);
    const akustik = r.vorgaben.find((v: Json) => v.id === 'akustik');
    expect(akustik.grundlage).toBe('beschreibung');
    expect(akustik.bereich).toBeNull();
    expect(r.vorgaben.find((v: Json) => v.id === 'kontrast')).toMatchObject({ grundlage: 'bild', bereich: [700, 40, 780, 700] });
    expect(r.verstoesse).toEqual(['kontrast', 'akustik']);
    expect(r.anfrageInversion).not.toBeNull();
  });

  it('überspringt Inversion bis Freigabe, wenn nichts verletzt ist', () => {
    const [r] = ausfuehren('Prüfung auswerten', { eingabe: geminiAntwort(pruefungsantwort()), knoten: { 'Eingabe prüfen': nachEingabe() } });
    expect(r.hatVerstoesse).toBe(false);
    expect(r.meldung.ereignisse.filter((e: Json) => e.status === 'uebersprungen').map((e: Json) => e.schritt)).toEqual(['inversion', 'rueckrufsuche', 'bewertung', 'freigabe']);
  });

  it('meldet eine KI-Antwort, die nicht zum Schema passt, mit klarer Fehlermeldung', () => {
    const unvollstaendig = pruefungsantwort();
    unvollstaendig.vorgaben.pop();
    const [r] = ausfuehren('Prüfung auswerten', { eingabe: geminiAntwort(unvollstaendig), knoten: { 'Eingabe prüfen': nachEingabe() } });
    expect(r.ok).toBe(false);
    expect(r.fehler).toContain('Schema');
    expect(r.meldung.fehler.schritt).toBe('ki-pruefung');

    const keinJson = { candidates: [{ content: { parts: [{ text: 'Hier ist keine Liste' }] } }] };
    expect(ausfuehren('Prüfung auswerten', { eingabe: keinJson, knoten: { 'Eingabe prüfen': nachEingabe() } })[0].fehler).toContain('kein gültiges JSON');

    const ausfall = { error: { message: 'The service is currently unavailable.' } };
    expect(ausfuehren('Prüfung auswerten', { eingabe: ausfall, knoten: { 'Eingabe prüfen': nachEingabe() } })[0].fehler).toContain('Gemini-Aufruf fehlgeschlagen');
  });
});

const NHTSA_24V051 = {
  NHTSACampaignNumber: '24V051000',
  Manufacturer: 'Tesla, Inc.',
  Component: 'ELECTRICAL SYSTEM: INSTRUMENT CLUSTER/PANEL',
  Summary: 'An incorrect font size is displayed on the instrument panel for the Brake, Park, and ABS warning lights.',
  Consequence: 'Warning lights with a smaller font size can make critical safety information difficult to read.',
  PotentialNumberofUnitsAffected: 2193869,
  ReportReceivedDate: '30/01/2024',
  Make: 'TESLA',
  Model: 'MODEL 3',
  ModelYear: '2020',
};

function szenarien(suchbegriffe: string[]) {
  return { szenarien: [{ vorgabeId: 'kontrast', titel: 'Warnleuchte übersehen', ablauf: 'Die Fahrerin liest die Warnung nicht.', folge: 'Auffahrunfall.', schwere: 4, wahrscheinlichkeit: 3, suchbegriffe }] };
}

function bisInversion(suchbegriffe: string[]) {
  const eingabe = nachEingabe();
  const pruefung = ausfuehren('Prüfung auswerten', {
    eingabe: geminiAntwort(pruefungsantwort({ kontrast: { bewertung: 'verletzt', box_2d: [10, 10, 50, 50] } })),
    knoten: { 'Eingabe prüfen': eingabe },
  })[0];
  const inversion = ausfuehren('Inversion auswerten', { eingabe: geminiAntwort(szenarien(suchbegriffe)), knoten: { 'Eingabe prüfen': eingabe, 'Prüfung auswerten': pruefung } })[0];
  return { eingabe, pruefung, inversion };
}

describe('Rückrufsuche und Referenzfall', () => {
  it('Inversion ohne Szenario zu einer verletzten Vorgabe wird als Fehler gemeldet', () => {
    const eingabe = nachEingabe();
    const pruefung = ausfuehren('Prüfung auswerten', {
      eingabe: geminiAntwort(pruefungsantwort({ kontrast: { bewertung: 'verletzt' } })),
      knoten: { 'Eingabe prüfen': eingabe },
    })[0];
    const [r] = ausfuehren('Inversion auswerten', { eingabe: geminiAntwort({ szenarien: [] }), knoten: { 'Eingabe prüfen': eingabe, 'Prüfung auswerten': pruefung } });
    expect(r.ok).toBe(false);
    expect(r.meldung.fehler.schritt).toBe('inversion');
  });

  it('ein Suchtreffer entsteht nur bei mindestens zwei passenden Suchbegriffen', () => {
    const { eingabe, pruefung, inversion } = bisInversion(['instrument cluster', 'warning light', 'font size']);
    const sammlung = ausfuehren('Rückrufe sammeln', {
      alle: [{ Count: 1, results: [NHTSA_24V051] }, { error: { message: 'Zeitüberschreitung' } }],
      knoten: { 'Eingabe prüfen': eingabe },
    })[0];
    expect(sammlung).toMatchObject({ abfragen: 2, fehlgeschlagen: 1 });
    const zu = ausfuehren('Rückrufe zuordnen', {
      eingabe: { results: [NHTSA_24V051] },
      knoten: { 'Eingabe prüfen': eingabe, 'Prüfung auswerten': pruefung, 'Inversion auswerten': inversion, 'Rückrufe sammeln': sammlung },
    })[0];
    expect(zu.befunde[0]).toMatchObject({ rueckrufStatus: 'treffer' });
    expect(zu.befunde[0].rueckruf.kampagne).toBe('24V051000');
    expect(zu.befunde[0].rueckruf).not.toHaveProperty('suchtext');
  });

  it('der Referenzfall wird nie zum Suchtreffer: ohne passende Suche bleibt der Befund bei "keiner"', () => {
    const { eingabe, pruefung, inversion } = bisInversion(['seat belt', 'airbag']);
    const sammlung = ausfuehren('Rückrufe sammeln', { alle: [{ Count: 1, results: [NHTSA_24V051] }], knoten: { 'Eingabe prüfen': eingabe } })[0];
    const zu = ausfuehren('Rückrufe zuordnen', {
      eingabe: { results: [NHTSA_24V051] },
      knoten: { 'Eingabe prüfen': eingabe, 'Prüfung auswerten': pruefung, 'Inversion auswerten': inversion, 'Rückrufe sammeln': sammlung },
    })[0];
    expect(zu.befunde[0].rueckrufStatus).toBe('keiner');
    expect(zu.befunde[0].rueckruf).toBeNull();
    expect(zu.referenzfall.status).toBe('abgerufen');
    expect(zu.referenzfall.hinweis).toContain('Kein Suchtreffer');
  });

  it('meldet fehlgeschlagene Abfragen ehrlich: alle Fahrzeug-Abfragen kaputt ergibt "fehler", nicht "keiner"', () => {
    const { eingabe, pruefung, inversion } = bisInversion(['instrument cluster', 'warning light']);
    const sammlung = ausfuehren('Rückrufe sammeln', { alle: [{ error: { message: 'x' } }, { error: { message: 'y' } }], knoten: { 'Eingabe prüfen': eingabe } })[0];
    const zu = ausfuehren('Rückrufe zuordnen', {
      eingabe: { error: { message: 'offline' } },
      knoten: { 'Eingabe prüfen': eingabe, 'Prüfung auswerten': pruefung, 'Inversion auswerten': inversion, 'Rückrufe sammeln': sammlung },
    })[0];
    expect(zu.befunde[0].rueckrufStatus).toBe('fehler');
    expect(zu.referenzfall.status).toBe('fehler');
  });
});

describe('Risikostufen, Freigabe und Protokoll', () => {
  const befund = (schwere: number, wahrscheinlichkeit: number, rueckrufStatus = 'keiner') => ({ befunde: [{ id: 'b-kontrast', vorgabeId: 'kontrast', schwere, wahrscheinlichkeit, rueckrufStatus }], runId: 'lauf-abc12345', callbackUrl: 'http://localhost:5173/api/callback' });
  // Der Knoten davor ist eine Meldung ans Dashboard; die Daten kommen deshalb aus "Rückrufe zuordnen", nicht aus der Eingabe.
  const stufe = (s: number, w: number, status?: string) =>
    ausfuehren('Risikostufen vergeben', { eingabe: { ok: true }, knoten: { 'Rückrufe zuordnen': befund(s, w, status) } })[0].befunde[0];

  it('vergibt die Stufen nach Schwere mal Wahrscheinlichkeit', () => {
    expect(stufe(5, 3).risiko).toBe('kritisch');
    expect(stufe(3, 3).risiko).toBe('hoch');
    expect(stufe(2, 2).risiko).toBe('mittel');
    expect(stufe(1, 2).risiko).toBe('niedrig');
  });

  it('hebt nur bei einem echten Suchtreffer auf mindestens "hoch"', () => {
    expect(stufe(1, 2, 'treffer').risiko).toBe('hoch');
    expect(stufe(1, 2, 'keiner').risiko).toBe('niedrig');
  });

  function vorProtokoll(entscheidungen: Json[]) {
    const eingabe = nachEingabe();
    const pruefung = ausfuehren('Prüfung auswerten', {
      eingabe: geminiAntwort(pruefungsantwort({ kontrast: { bewertung: 'verletzt' }, ablenkung: { bewertung: 'verletzt' } })),
      knoten: { 'Eingabe prüfen': eingabe },
    })[0];
    const risiko = { befunde: ['kontrast', 'ablenkung'].map((id) => ({ id: 'b-' + id, vorgabeId: id, vorgabe: id, rueckrufStatus: 'keiner', rueckruf: null })) };
    return ausfuehren('Protokoll erstellen', {
      eingabe: { body: { entscheidungen } },
      knoten: { 'Eingabe prüfen': eingabe, 'Prüfung auswerten': pruefung, 'Risikostufen vergeben': risiko, 'Rückrufe zuordnen': { referenzfall: { status: 'abgerufen' } } },
      env: { PROTOKOLL_ORDNER: 'C:/p' },
    })[0];
  }

  it('lehnt unvollständige Entscheidungen ab', () => {
    const r = vorProtokoll([{ befundId: 'b-kontrast', entscheidung: 'bestaetigt' }]);
    expect(r.ok).toBe(false);
    expect(r.meldung.fehler.schritt).toBe('freigabe');
  });

  it('erstellt das Protokoll mit Abgleich zu den im Lab eingebauten Fehlern', () => {
    const r = vorProtokoll([
      { befundId: 'b-kontrast', entscheidung: 'bestaetigt' },
      { befundId: 'b-ablenkung', entscheidung: 'verworfen' },
    ]);
    expect(r.ok).toBe(true);
    expect(r.protokoll.zusammenfassung).toEqual({ befunde: 2, bestaetigt: 1, verworfen: 1 });
    // eingebaut waren kontrast und akustik; akustik ist nicht am Bild prüfbar und zählt nicht mit.
    expect(r.protokoll.abgleich).toEqual({ eingebaut: ['kontrast'], gefunden: ['kontrast'], verpasst: [], zusaetzlich: ['ablenkung'], nichtPruefbar: ['akustik'] });
    expect(r.dateipfad).toBe('C:/p/protokoll-lauf-abc12345.json');
    expect(JSON.parse(Buffer.from(r.protokollBase64, 'base64').toString('utf-8')).runId).toBe('lauf-abc12345');
  });
});
