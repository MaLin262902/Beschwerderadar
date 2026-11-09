import {
  BEWERTUNGEN,
  RISIKOSTUFEN,
  SCHRITT_IDS,
  SCHRITT_STATUS,
  leereSchritte,
  type Befund,
  type Entscheidung,
  type Lauf,
  type LaufDaten,
  type Meldung,
  type SchrittId,
  type VorgabeErgebnis,
} from './typen';

type Pruefung<T> = { ok: true; wert: T } | { ok: false; fehler: string };

const istObjekt = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const istText = (x: unknown): x is string => typeof x === 'string';

function istBereich(x: unknown): boolean {
  return x === null || x === undefined || (Array.isArray(x) && x.length === 4 && x.every((n) => typeof n === 'number'));
}

export function istVorgabeErgebnis(x: unknown): x is VorgabeErgebnis {
  return (
    istObjekt(x) &&
    istText(x.id) &&
    BEWERTUNGEN.includes(x.bewertung as never) &&
    (x.grundlage === 'bild' || x.grundlage === 'beschreibung') &&
    istText(x.begruendung) &&
    istText(x.beleg) &&
    istBereich(x.bereich)
  );
}

export function istBefund(x: unknown): x is Befund {
  return (
    istObjekt(x) &&
    istText(x.id) &&
    istText(x.vorgabeId) &&
    istText(x.vorgabe) &&
    istText(x.begruendung) &&
    istObjekt(x.szenario) &&
    istText(x.szenario.titel) &&
    istText(x.szenario.ablauf) &&
    istText(x.szenario.folge) &&
    typeof x.schwere === 'number' &&
    typeof x.wahrscheinlichkeit === 'number' &&
    RISIKOSTUFEN.includes(x.risiko as never) &&
    ['treffer', 'keiner', 'fehler'].includes(x.rueckrufStatus as string) &&
    (x.rueckruf === null || istObjekt(x.rueckruf)) &&
    istBereich(x.bereich)
  );
}

/** Prüft eine Nachricht von n8n, bevor sie in den Lauf übernommen wird. */
export function pruefeMeldung(x: unknown): Pruefung<Meldung> {
  if (!istObjekt(x)) return { ok: false, fehler: 'Nachricht ist kein Objekt' };
  if (!istText(x.runId) || x.runId.length === 0 || x.runId.length > 80) return { ok: false, fehler: 'runId fehlt' };
  const meldung: Meldung = { runId: x.runId };

  if (x.ereignisse !== undefined) {
    if (!Array.isArray(x.ereignisse)) return { ok: false, fehler: 'ereignisse ist keine Liste' };
    for (const e of x.ereignisse) {
      if (!istObjekt(e) || !SCHRITT_IDS.includes(e.schritt as SchrittId) || !SCHRITT_STATUS.includes(e.status as never)) {
        return { ok: false, fehler: `Ungültiges Ereignis: ${JSON.stringify(e)}` };
      }
    }
    meldung.ereignisse = x.ereignisse as Meldung['ereignisse'];
  }

  if (x.fehler !== undefined) {
    if (!istObjekt(x.fehler) || !istText(x.fehler.meldung)) return { ok: false, fehler: 'fehler.meldung fehlt' };
    if (x.fehler.schritt !== undefined && !SCHRITT_IDS.includes(x.fehler.schritt as SchrittId)) {
      return { ok: false, fehler: 'fehler.schritt unbekannt' };
    }
    meldung.fehler = { schritt: x.fehler.schritt as SchrittId | undefined, meldung: x.fehler.meldung };
  }

  if (x.daten !== undefined) {
    if (!istObjekt(x.daten)) return { ok: false, fehler: 'daten ist kein Objekt' };
    const d = x.daten;
    const daten: Partial<LaufDaten> = {};
    if (d.vorgaben !== undefined) {
      if (!Array.isArray(d.vorgaben) || !d.vorgaben.every(istVorgabeErgebnis)) return { ok: false, fehler: 'daten.vorgaben ungültig' };
      daten.vorgaben = d.vorgaben;
    }
    if (d.gesamteindruck !== undefined) {
      if (!istText(d.gesamteindruck)) return { ok: false, fehler: 'daten.gesamteindruck ungültig' };
      daten.gesamteindruck = d.gesamteindruck;
    }
    if (d.befunde !== undefined) {
      if (!Array.isArray(d.befunde) || !d.befunde.every(istBefund)) return { ok: false, fehler: 'daten.befunde ungültig' };
      daten.befunde = d.befunde;
    }
    if (d.referenzfall !== undefined) {
      if (!istObjekt(d.referenzfall) || !['abgerufen', 'fehler'].includes(d.referenzfall.status as string)) {
        return { ok: false, fehler: 'daten.referenzfall ungültig' };
      }
      daten.referenzfall = d.referenzfall as unknown as LaufDaten['referenzfall'];
    }
    if (d.resumeUrl !== undefined) {
      if (!istText(d.resumeUrl)) return { ok: false, fehler: 'daten.resumeUrl ungültig' };
      daten.resumeUrl = d.resumeUrl;
    }
    if (d.protokoll !== undefined) {
      if (!istObjekt(d.protokoll) || !istText(d.protokoll.runId)) return { ok: false, fehler: 'daten.protokoll ungültig' };
      daten.protokoll = d.protokoll as unknown as LaufDaten['protokoll'];
    }
    if (d.protokollDatei !== undefined) daten.protokollDatei = istText(d.protokollDatei) ? d.protokollDatei : null;
    if (d.modell !== undefined && istText(d.modell)) daten.modell = d.modell;
    meldung.daten = daten;
  }
  return { ok: true, wert: meldung };
}

export function neuerLauf(runId: string, beschreibung: string, eingebaut: string[], hatBild: boolean, jetzt = new Date()): Lauf {
  const zeit = jetzt.toISOString();
  return {
    runId,
    gestartet: zeit,
    aktualisiert: zeit,
    beschreibung,
    eingebaut,
    hatBild,
    schritte: leereSchritte(),
    vorgaben: null,
    gesamteindruck: null,
    befunde: null,
    referenzfall: null,
    warteAufFreigabe: false,
    freigabeGesendet: false,
    protokoll: null,
    protokollDatei: null,
    modell: null,
    fehler: null,
  };
}

/** Wendet eine geprüfte Nachricht auf den Lauf an. Gibt den neuen Lauf zurück, der alte bleibt unverändert. */
export function wendeMeldungAn(lauf: Lauf, meldung: Meldung, resumeUrlSpeichern: (url: string) => void, jetzt = new Date()): Lauf {
  const neu: Lauf = { ...lauf, schritte: { ...lauf.schritte }, aktualisiert: jetzt.toISOString() };
  for (const e of meldung.ereignisse ?? []) neu.schritte[e.schritt] = e.status;
  const d = meldung.daten;
  if (d) {
    if (d.vorgaben) neu.vorgaben = d.vorgaben;
    if (d.gesamteindruck !== undefined) neu.gesamteindruck = d.gesamteindruck;
    if (d.befunde) neu.befunde = d.befunde;
    if (d.referenzfall) neu.referenzfall = d.referenzfall;
    if (d.protokoll) neu.protokoll = d.protokoll;
    if (d.protokollDatei !== undefined) neu.protokollDatei = d.protokollDatei;
    if (d.modell) neu.modell = d.modell;
    if (d.resumeUrl) {
      resumeUrlSpeichern(d.resumeUrl);
      neu.warteAufFreigabe = true;
    }
  }
  if (neu.schritte.freigabe === 'fertig' || neu.schritte.freigabe === 'uebersprungen') neu.warteAufFreigabe = false;
  if (meldung.fehler) {
    const schritt = meldung.fehler.schritt ?? SCHRITT_IDS.find((id) => neu.schritte[id] === 'laeuft') ?? null;
    if (schritt) neu.schritte[schritt] = 'fehler';
    neu.fehler = { schritt, meldung: meldung.fehler.meldung };
    neu.warteAufFreigabe = false;
  }
  return neu;
}

/** Ob das Dashboard mit dem Abfragen aufhören kann. */
export function laufBeendet(lauf: Lauf): boolean {
  return lauf.fehler !== null || lauf.schritte.fertig === 'fertig';
}

/** Alle Befunde müssen genau einmal entschieden sein, bevor der Workflow fortgesetzt wird. */
export function pruefeFreigabe(befunde: Befund[], entscheidungen: unknown): Pruefung<Entscheidung[]> {
  if (!Array.isArray(entscheidungen)) return { ok: false, fehler: 'entscheidungen fehlt' };
  const liste: Entscheidung[] = [];
  for (const e of entscheidungen) {
    if (!istObjekt(e) || !istText(e.befundId) || (e.entscheidung !== 'bestaetigt' && e.entscheidung !== 'verworfen')) {
      return { ok: false, fehler: `Ungültige Entscheidung: ${JSON.stringify(e)}` };
    }
    liste.push({ befundId: e.befundId, entscheidung: e.entscheidung });
  }
  const ids = new Set(befunde.map((b) => b.id));
  const entschieden = new Set(liste.map((e) => e.befundId));
  if (entschieden.size !== liste.length) return { ok: false, fehler: 'Ein Befund wurde mehrfach entschieden' };
  for (const e of liste) if (!ids.has(e.befundId)) return { ok: false, fehler: `Unbekannter Befund: ${e.befundId}` };
  const offen = [...ids].filter((id) => !entschieden.has(id));
  if (offen.length > 0) return { ok: false, fehler: `Noch nicht entschieden: ${offen.join(', ')}` };
  return { ok: true, wert: liste };
}
