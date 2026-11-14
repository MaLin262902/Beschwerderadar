import {
  SCHRITT_IDS,
  SCHRITT_STATUS,
  leereSchritte,
  type Buendel,
  type Einstellungen,
  type Fahrzeug,
  type Lauf,
  type LaufDaten,
  type Meldung,
  type SchrittId,
} from './typen';

/** Größtes Stück Anfrage oder Antwort, das im Systemfenster aufklappbar bleibt. */
const MAX_DETAIL = 6000;
const MAX_VERLAUF = 300;

type Pruefung<T> = { ok: true; wert: T } | { ok: false; fehler: string };

const istObjekt = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const istText = (x: unknown): x is string => typeof x === 'string';

export function istFahrzeug(x: unknown): x is Fahrzeug {
  return istObjekt(x) && istText(x.make) && x.make.length > 0 && istText(x.model) && x.model.length > 0 && Number.isInteger(x.modelYear) && (x.modelYear as number) > 1980 && (x.modelYear as number) < 2100;
}

export function istBuendel(x: unknown): x is Buendel {
  return (
    istObjekt(x) &&
    istText(x.id) &&
    istText(x.label) &&
    istText(x.kategorie) &&
    x.kategorie.length > 0 &&
    (x.vonKi === undefined || typeof x.vonKi === 'boolean') &&
    typeof x.anzahl === 'number' &&
    typeof x.mitUnfall === 'number' &&
    Array.isArray(x.beschwerden) &&
    x.beschwerden.every((b) => istObjekt(b) && typeof b.odiNumber === 'number' && istText(b.original) && istText(b.kurzfassung))
  );
}

const istAusgeschlossen = (x: unknown) =>
  istObjekt(x) && typeof x.odiNumber === 'number' && istText(x.original) && istText(x.kurzfassung) && istText(x.label);
const istRueckruf = (x: unknown) => istObjekt(x) && istText(x.kampagne) && istText(x.url) && istText(x.zusammenfassung);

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
    if (x.fehler.schritt !== undefined && !SCHRITT_IDS.includes(x.fehler.schritt as SchrittId)) return { ok: false, fehler: 'fehler.schritt unbekannt' };
    meldung.fehler = { schritt: x.fehler.schritt as SchrittId | undefined, meldung: x.fehler.meldung };
  }

  if (x.verlauf !== undefined) {
    if (!Array.isArray(x.verlauf) || x.verlauf.length > 50) return { ok: false, fehler: 'verlauf ungültig' };
    const zeilen: NonNullable<Meldung['verlauf']> = [];
    for (const v of x.verlauf) {
      if (!istObjekt(v) || !istText(v.text) || v.text.trim().length === 0) return { ok: false, fehler: 'verlauf: Eintrag ohne Text' };
      let detail: { titel: string; text: string }[] | undefined;
      if (v.detail !== undefined) {
        if (!Array.isArray(v.detail) || !v.detail.every((t) => istObjekt(t) && istText(t.titel) && istText(t.text))) return { ok: false, fehler: 'verlauf: detail ungültig' };
        detail = (v.detail as { titel: string; text: string }[]).map((t) => ({ titel: t.titel.slice(0, 100), text: t.text.slice(0, MAX_DETAIL) }));
      }
      zeilen.push({ text: v.text.slice(0, 300), ...(detail ? { detail } : {}) });
    }
    meldung.verlauf = zeilen;
  }

  if (x.daten !== undefined) {
    if (!istObjekt(x.daten)) return { ok: false, fehler: 'daten ist kein Objekt' };
    const d = x.daten;
    const daten: Partial<LaufDaten> = {};
    if (d.quelle !== undefined) {
      if (!istObjekt(d.quelle) || (d.quelle.art !== 'live' && d.quelle.art !== 'cache') || !istText(d.quelle.abgerufenAm)) return { ok: false, fehler: 'daten.quelle ungültig' };
      daten.quelle = d.quelle as unknown as LaufDaten['quelle'];
    }
    for (const feld of ['anzahlBeschwerden', 'anzahlBedienprobleme'] as const) {
      if (d[feld] !== undefined) {
        if (typeof d[feld] !== 'number') return { ok: false, fehler: `daten.${feld} ungültig` };
        daten[feld] = d[feld] as number;
      }
    }
    if (d.buendel !== undefined) {
      if (!Array.isArray(d.buendel) || !d.buendel.every(istBuendel)) return { ok: false, fehler: 'daten.buendel ungültig' };
      daten.buendel = d.buendel;
    }
    if (d.ausgeschlossen !== undefined) {
      if (!Array.isArray(d.ausgeschlossen) || !d.ausgeschlossen.every(istAusgeschlossen)) return { ok: false, fehler: 'daten.ausgeschlossen ungültig' };
      daten.ausgeschlossen = d.ausgeschlossen as LaufDaten['ausgeschlossen'];
    }
    if (d.rueckrufe !== undefined) {
      if (!Array.isArray(d.rueckrufe) || !d.rueckrufe.every(istRueckruf)) return { ok: false, fehler: 'daten.rueckrufe ungültig' };
      daten.rueckrufe = d.rueckrufe as LaufDaten['rueckrufe'];
    }
    if (d.rueckrufeStatus !== undefined) {
      if (d.rueckrufeStatus !== 'ok' && d.rueckrufeStatus !== 'fehler') return { ok: false, fehler: 'daten.rueckrufeStatus ungültig' };
      daten.rueckrufeStatus = d.rueckrufeStatus;
    }
    if (d.resumeUrl !== undefined) {
      if (!istText(d.resumeUrl)) return { ok: false, fehler: 'daten.resumeUrl ungültig' };
      daten.resumeUrl = d.resumeUrl;
    }
    if (d.protokoll !== undefined) {
      if (!istObjekt(d.protokoll) || !istText(d.protokoll.runId) || !Array.isArray(d.protokoll.buendel)) return { ok: false, fehler: 'daten.protokoll ungültig' };
      daten.protokoll = d.protokoll as unknown as LaufDaten['protokoll'];
    }
    for (const feld of ['protokollDatei', 'berichtDatei'] as const) {
      if (d[feld] !== undefined) daten[feld] = istText(d[feld]) ? (d[feld] as string) : null;
    }
    if (d.modell !== undefined && istText(d.modell)) daten.modell = d.modell;
    meldung.daten = daten;
  }
  return { ok: true, wert: meldung };
}

export function neuerLauf(runId: string, fahrzeug: Fahrzeug, einstellungen: Einstellungen, jetzt = new Date()): Lauf {
  const zeit = jetzt.toISOString();
  return {
    runId,
    gestartet: zeit,
    aktualisiert: zeit,
    fahrzeug,
    einstellungen,
    schritte: leereSchritte(),
    quelle: null,
    anzahlBeschwerden: null,
    anzahlBedienprobleme: null,
    buendel: null,
    ausgeschlossen: null,
    rueckrufe: null,
    rueckrufeStatus: null,
    warteAufFreigabe: false,
    freigabeGesendet: false,
    protokoll: null,
    protokollDatei: null,
    berichtDatei: null,
    modell: null,
    verlauf: [],
    fehler: null,
  };
}

/** Wendet eine geprüfte Nachricht auf den Lauf an. Gibt den neuen Lauf zurück, der alte bleibt unverändert. */
export function wendeMeldungAn(lauf: Lauf, meldung: Meldung, resumeUrlSpeichern: (url: string) => void, jetzt = new Date()): Lauf {
  const neu: Lauf = { ...lauf, schritte: { ...lauf.schritte }, aktualisiert: jetzt.toISOString() };
  for (const e of meldung.ereignisse ?? []) neu.schritte[e.schritt] = e.status;
  if (meldung.verlauf?.length) {
    const zeit = jetzt.toISOString();
    neu.verlauf = [...lauf.verlauf, ...meldung.verlauf.map((v) => ({ zeit, ...v }))].slice(-MAX_VERLAUF);
  }
  const d = meldung.daten;
  if (d) {
    if (d.quelle) neu.quelle = d.quelle;
    if (d.anzahlBeschwerden !== undefined) neu.anzahlBeschwerden = d.anzahlBeschwerden;
    if (d.anzahlBedienprobleme !== undefined) neu.anzahlBedienprobleme = d.anzahlBedienprobleme;
    if (d.buendel) neu.buendel = d.buendel;
    if (d.ausgeschlossen) neu.ausgeschlossen = d.ausgeschlossen;
    if (d.rueckrufe) neu.rueckrufe = d.rueckrufe;
    if (d.rueckrufeStatus) neu.rueckrufeStatus = d.rueckrufeStatus;
    if (d.protokoll) neu.protokoll = d.protokoll;
    if (d.protokollDatei !== undefined) neu.protokollDatei = d.protokollDatei;
    if (d.berichtDatei !== undefined) neu.berichtDatei = d.berichtDatei;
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
    neu.verlauf = [...neu.verlauf, { zeit: jetzt.toISOString(), text: `Fehler: ${meldung.fehler.meldung}`.slice(0, 300) }].slice(-MAX_VERLAUF);
    neu.warteAufFreigabe = false;
  }
  return neu;
}

/** Ob das Dashboard mit dem Abfragen aufhören kann. */
export function laufBeendet(lauf: Lauf): boolean {
  return lauf.fehler !== null || lauf.schritte.bericht === 'fertig';
}
