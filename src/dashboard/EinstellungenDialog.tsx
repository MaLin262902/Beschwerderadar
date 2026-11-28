import { useEffect, useRef, useState } from 'react';
import { holeVerfuegbar, type Verfuegbar } from '../api/client';
import {
  ANZAHL_STUFEN,
  FAHRZEUGE,
  GEMINI_AUFRUFE_PRO_MINUTE,
  GEMINI_AUFRUFE_PRO_TAG,
  MAX_BESCHWERDEN,
  MAX_PROBLEMFELDER,
  MIN_BESCHWERDEN,
  STANDARD_PROBLEMFELDER,
  ZEITRAUM_MONATE,
  monateZurueck,
  pruefeEinstellungen,
  pruefeProblemfelder,
  schaetzeAufwand,
} from '../gemeinsam/radar';
import { grenzen, leseStandardfelder, merkeStandardfelder, type Auswahl, type Zeitraum } from './useEinstellungen';
import styles from './Zusatz.module.css';

/** Text zur Schätzung, die vor dem Start und im Dialog steht. */
export function aufwandText(anzahl: number): string {
  const a = schaetzeAufwand(anzahl);
  const minuten = Math.max(1, Math.round(a.sekunden / 60));
  return `etwa ${a.aufrufe} Aufrufe an Gemini (kostenlos erlaubt: ${GEMINI_AUFRUFE_PRO_MINUTE} pro Minute, ${GEMINI_AUFRUFE_PRO_TAG} pro Tag, geteilt mit allen, die den Schlüssel nutzen), rund ${minuten} ${minuten === 1 ? 'Minute' : 'Minuten'}`;
}

const tagDe = (iso: string) => iso.split('-').reverse().join('.');
const monatDe = (iso: string) => iso.slice(5, 7) + '.' + iso.slice(0, 4);

/** Wie viele Beschwerden die NHTSA im Zeitraum führt (null, solange die Zahlen fehlen). */
export function zaehle(v: Verfuegbar | null, z: Zeitraum): number | null {
  if (!v) return null;
  const g = grenzen(z);
  return v.tage.filter((t) => (!g.von || t >= g.von) && (!g.bis || t <= g.bis)).length;
}

/** Bearbeitbare Liste von Problemfeldern */
function FelderListe({ felder, onFelder }: { felder: string[]; onFelder: (felder: string[]) => void }) {
  return (
    <ul className={styles.felder}>
      {felder.map((f, i) => (
        <li key={i}>
          <input aria-label={`Problemfeld ${i + 1}`} value={f} maxLength={60} onChange={(e) => onFelder(felder.map((x, k) => (k === i ? e.target.value : x)))} />
          <button type="button" className={styles.klein} onClick={() => onFelder(felder.filter((_, k) => k !== i))} disabled={felder.length <= 1} aria-label={`Problemfeld ${i + 1} entfernen`}>
            Entfernen
          </button>
        </li>
      ))}
    </ul>
  );
}

const gleich = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x.trim() === b[i].trim());

interface Props {
  offen: boolean;
  auswahl: Auswahl;
  onSpeichern: (auswahl: Auswahl) => void;
  onSchliessen: () => void;
}

/** Menge oder Zeitraum der Beschwerden und die Problemfelder festlegen. Gilt für den nächsten Abruf und wird im Browser gemerkt. */
export function EinstellungenDialog({ offen, auswahl, onSpeichern, onSchliessen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [art, setArt] = useState<Auswahl['art']>(auswahl.art);
  const [anzahl, setAnzahl] = useState(String(auswahl.einstellungen.anzahl));
  const [felder, setFelder] = useState<string[]>(auswahl.einstellungen.problemfelder);
  const [zeitraum, setZeitraum] = useState<Zeitraum>(auswahl.zeitraum);
  const [verfuegbar, setVerfuegbar] = useState<Verfuegbar | null>(null);
  const [laedt, setLaedt] = useState(false);
  // Standard-Problemfelder: der gespeicherte Stand, der Entwurf in der Unteransicht (null: Hauptansicht) und die Rückmeldung
  const [standard, setStandard] = useState<string[]>(leseStandardfelder);
  const [entwurf, setEntwurf] = useState<string[] | null>(null);
  const [hinweis, setHinweis] = useState('');
  const zahnrad = useRef<HTMLButtonElement>(null);
  const warUnteransicht = useRef(false);
  const fahrzeug = FAHRZEUGE[auswahl.fahrzeug];

  // Beim Öffnen mit dem gespeicherten Stand beginnen, damit „Abbrechen“ nichts hinterlässt, und die Zahlen der NHTSA holen.
  useEffect(() => {
    if (!offen) {
      if (dialog.current?.open) dialog.current.close();
      return;
    }
    setArt(auswahl.art);
    setAnzahl(String(auswahl.einstellungen.anzahl));
    setFelder(auswahl.einstellungen.problemfelder);
    setZeitraum(auswahl.zeitraum);
    setStandard(leseStandardfelder());
    setEntwurf(null);
    setHinweis('');
    if (!dialog.current?.open) dialog.current?.showModal();
    let aktiv = true;
    setLaedt(true);
    setVerfuegbar(null);
    void holeVerfuegbar(auswahl.fahrzeug).then((v) => {
      if (aktiv) {
        setVerfuegbar(v);
        setLaedt(false);
      }
    });
    return () => {
      aktiv = false;
    };
  }, [offen, auswahl]);

  // Beim Wechsel der Ansicht den Fokus im Dialog halten: ins erste Feld, zurück auf den Knopf „Einstellungen“.
  const unteransicht = entwurf !== null;
  useEffect(() => {
    if (unteransicht) dialog.current?.querySelector('input')?.focus();
    else if (warUnteransicht.current) zahnrad.current?.focus();
    warUnteransicht.current = unteransicht;
  }, [unteransicht]);

  const nachAnzahl = art === 'anzahl';
  const zahl = Number(anzahl);
  const gueltigeZahl = Number.isInteger(zahl) && zahl >= MIN_BESCHWERDEN && zahl <= MAX_BESCHWERDEN;
  const pruefung = pruefeEinstellungen({
    // Bei „Zeitraum“ spielt die eingetippte Zahl keine Rolle, auch keine ungültige.
    anzahl: nachAnzahl ? zahl : MAX_BESCHWERDEN,
    problemfelder: felder.map((f) => f.trim()),
    ...(nachAnzahl ? {} : grenzen(zeitraum)),
  });
  const imZeitraum = zaehle(verfuegbar, zeitraum);
  // Wie viele Beschwerden der Lauf tatsächlich bekommt
  const wirksam = nachAnzahl ? (gueltigeZahl ? Math.min(zahl, verfuegbar?.gesamt ?? zahl) : 0) : Math.min(imZeitraum ?? 0, MAX_BESCHWERDEN);
  const gross = wirksam > 100;
  const leer = !nachAnzahl && imZeitraum === 0;

  const entwurfPruefung = entwurf ? pruefeProblemfelder(entwurf.map((f) => f.trim())) : null;

  const speichereStandard = () => {
    if (!entwurfPruefung?.ok) return;
    const neu = entwurfPruefung.problemfelder;
    // Stand die Liste noch auf dem alten Standard, zieht sie mit. Eigene Änderungen bleiben unangetastet.
    const mitziehen = gleich(felder, standard);
    merkeStandardfelder(neu);
    setStandard(neu);
    if (mitziehen) setFelder(neu);
    setHinweis(
      mitziehen
        ? 'Standard gespeichert und in die Liste übernommen. Mit „Speichern“ gilt die Liste für den nächsten Abruf.'
        : 'Standard gespeichert. Mit „Standard wiederherstellen“ übernehmen Sie ihn in die Liste.',
    );
    setEntwurf(null);
  };

  /** Eine eckige Auswahlkachel. Ein Klick wählt auch die zugehörige Seite. */
  const zeitKachel = (z: Zeitraum, name: string, zusatzText?: string) => {
    const gewaehlt = zeitraum.art === z.art && (z.art !== 'monate' || (zeitraum.art === 'monate' && zeitraum.monate === z.monate));
    const n = zaehle(verfuegbar, z);
    return (
      <button
        key={name}
        type="button"
        className={styles.kachel}
        aria-pressed={!nachAnzahl && gewaehlt}
        onClick={() => {
          setArt('zeitraum');
          setZeitraum(z);
        }}
      >
        <strong>{name}</strong>
        <span>{zusatzText ?? (n === null ? '' : `${n.toLocaleString('de-DE')} Beschw.`)}</span>
      </button>
    );
  };

  const wahlKopf = (wert: Auswahl['art'], titel: string, text: string) => (
    <button type="button" role="radio" aria-checked={art === wert} className={styles.wahlKopf} onClick={() => setArt(wert)}>
      <span className={styles.wahlHaken} aria-hidden="true">{art === wert ? '✓' : ''}</span>
      <span>
        <strong>{titel}</strong>
        <span className={styles.leise}>{text}</span>
      </span>
    </button>
  );

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      onClose={onSchliessen}
      onCancel={onSchliessen}
      onKeyDown={(e) => {
        // „Esc“ führt aus der Unteransicht zuerst zurück zu den Einstellungen.
        if (entwurf && e.key === 'Escape') {
          e.preventDefault();
          setEntwurf(null);
        }
      }}
      aria-labelledby="einst-titel"
    >
      <form
        method="dialog"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (entwurf) return speichereStandard();
          if (!pruefung.ok || leer) return;
          onSpeichern({
            ...auswahl,
            art,
            zeitraum,
            einstellungen: { anzahl: gueltigeZahl ? zahl : auswahl.einstellungen.anzahl, problemfelder: pruefung.einstellungen.problemfelder },
          });
        }}
      >
        {entwurf ? (
          <>
            <h2 id="einst-titel">Standard-Problemfelder</h2>
            <p className={styles.leise}>
              Dieser Standard bleibt in diesem Browser gespeichert. „Standard wiederherstellen“ setzt die Liste der Einstellungen auf diese Felder zurück.
            </p>
            <fieldset className={styles.gruppe}>
              <legend>Standard (höchstens {MAX_PROBLEMFELDER})</legend>
              <FelderListe felder={entwurf} onFelder={setEntwurf} />
              <div className={styles.zeile}>
                <button type="button" className={styles.klein} onClick={() => setEntwurf([...entwurf, ''])} disabled={entwurf.length >= MAX_PROBLEMFELDER}>
                  Problemfeld hinzufügen
                </button>
                <button type="button" className={styles.klein} onClick={() => setEntwurf(felder)}>
                  Aktuelle Liste übernehmen
                </button>
                <button type="button" className={styles.klein} onClick={() => setEntwurf(STANDARD_PROBLEMFELDER)}>
                  Ursprüngliche Vorgabe laden
                </button>
              </div>
            </fieldset>
            {entwurfPruefung && !entwurfPruefung.ok && (
              <p role="alert" className={styles.fehlerText}>
                {entwurfPruefung.fehler}
              </p>
            )}
            <div className={styles.dialogFuss}>
              <button type="button" className={styles.knopfLeise} onClick={() => setEntwurf(null)}>
                Zurück
              </button>
              <button type="submit" className={styles.knopfHaupt} disabled={!entwurfPruefung?.ok}>
                Als Standard speichern
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="einst-titel">Einstellungen</h2>
            <p className={styles.leise}>Gelten für den nächsten Abruf und bleiben in diesem Browser gespeichert.</p>

            <p className={styles.leise} role="status">
              {laedt && `Zahlen der NHTSA zu ${fahrzeug.make} ${fahrzeug.model} ${fahrzeug.modelYear} werden geladen …`}
              {!laedt && verfuegbar && (
                <>
                  Die NHTSA führt zu {fahrzeug.make} {fahrzeug.model} {fahrzeug.modelYear} insgesamt <strong>{verfuegbar.gesamt.toLocaleString('de-DE')} Beschwerden</strong>
                  {verfuegbar.aeltestes && verfuegbar.neuestes ? `, eingegangen von ${monatDe(verfuegbar.aeltestes)} bis ${monatDe(verfuegbar.neuestes)}` : ''}.
                </>
              )}
              {!laedt && !verfuegbar && 'Die Zahlen der NHTSA sind gerade nicht abrufbar. Die Auswahl funktioniert trotzdem.'}
            </p>

            <div className={styles.entwederOder} role="radiogroup" aria-label="Welche Beschwerden: entweder nach Anzahl oder nach Zeitraum">
              <section className={styles.wahl} data-aktiv={nachAnzahl ? 'ja' : 'nein'}>
                {wahlKopf('anzahl', 'Nach Anzahl', 'Die neuesten Beschwerden')}
                <div className={styles.wahlInhalt}>
                  <div className={styles.kacheln}>
                    {ANZAHL_STUFEN.map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={styles.kachel}
                        aria-pressed={nachAnzahl && zahl === n}
                        onClick={() => {
                          setArt('anzahl');
                          setAnzahl(String(n));
                        }}
                      >
                        <strong>{n}</strong>
                      </button>
                    ))}
                  </div>
                  <label className={styles.feld}>
                    <span>oder eigene Zahl ({MIN_BESCHWERDEN} bis {MAX_BESCHWERDEN})</span>
                    <input type="number" min={MIN_BESCHWERDEN} max={MAX_BESCHWERDEN} step={1} value={anzahl} onFocus={() => setArt('anzahl')} onChange={(e) => setAnzahl(e.target.value)} inputMode="numeric" />
                  </label>
                </div>
              </section>

              <section className={styles.wahl} data-aktiv={nachAnzahl ? 'nein' : 'ja'}>
                {wahlKopf('zeitraum', 'Nach Zeitraum', `Alle aus dieser Zeit, höchstens ${MAX_BESCHWERDEN}`)}
                <div className={styles.wahlInhalt}>
                  <div className={styles.kacheln}>
                    {zeitKachel({ art: 'alle' }, 'Alle')}
                    {ZEITRAUM_MONATE.map((m) => zeitKachel({ art: 'monate', monate: m }, `${m} Monate`))}
                    {zeitKachel(
                      zeitraum.art === 'eigen' ? zeitraum : { art: 'eigen', von: monateZurueck(new Date(), 12), bis: new Date().toISOString().slice(0, 10) },
                      'Eigener',
                      zeitraum.art === 'eigen' ? undefined : 'von … bis',
                    )}
                  </div>
                  {zeitraum.art === 'monate' && !nachAnzahl && <p className={styles.leise}>Seit {tagDe(monateZurueck(new Date(), zeitraum.monate))}</p>}
                  {zeitraum.art === 'eigen' && !nachAnzahl && (
                    <div className={styles.zeile}>
                      <label className={styles.feld}>
                        <span>von</span>
                        <input type="date" value={zeitraum.von} max={zeitraum.bis} onChange={(e) => e.target.value && setZeitraum({ ...zeitraum, von: e.target.value })} />
                      </label>
                      <label className={styles.feld}>
                        <span>bis</span>
                        <input type="date" value={zeitraum.bis} min={zeitraum.von} onChange={(e) => e.target.value && setZeitraum({ ...zeitraum, bis: e.target.value })} />
                      </label>
                    </div>
                  )}
                </div>
              </section>
            </div>

            {leer && <p className={styles.fehlerText}>In diesem Zeitraum hat die NHTSA keine Beschwerden. Bitte einen größeren Zeitraum wählen.</p>}
            {wirksam > 0 && (
              <p className={gross ? styles.warnung : styles.leise} role="status">
                {nachAnzahl && verfuegbar && verfuegbar.gesamt < zahl ? `Es gibt nur ${verfuegbar.gesamt.toLocaleString('de-DE')} Beschwerden, genutzt werden alle. ` : ''}
                {!nachAnzahl && imZeitraum !== null && imZeitraum > MAX_BESCHWERDEN ? `Im Zeitraum liegen ${imZeitraum.toLocaleString('de-DE')} Beschwerden, genutzt werden die neuesten ${MAX_BESCHWERDEN}. ` : ''}
                {gross ? 'Achtung: ' : ''}
                {wirksam.toLocaleString('de-DE')} Beschwerden, {aufwandText(wirksam)}.{gross ? ' Der Lauf macht zwischen den Aufrufen kurze Pausen, damit die Minutengrenze hält. Mehrere große Läufe am Tag können das Tageslimit aufbrauchen.' : ''}
              </p>
            )}

            <fieldset className={styles.gruppe}>
              <legend>Problemfelder (höchstens {MAX_PROBLEMFELDER})</legend>
              <p className={styles.leise}>In diese Felder ordnet die KI die Beschwerden ein. Fehlt ein passendes, darf sie ein neues vorschlagen. Der Vorschlag wird bei der Freigabe angezeigt und von Ihnen bestätigt.</p>
              <FelderListe felder={felder} onFelder={setFelder} />
              <div className={styles.zeile}>
                <button type="button" className={styles.klein} onClick={() => setFelder([...felder, ''])} disabled={felder.length >= MAX_PROBLEMFELDER}>
                  Problemfeld hinzufügen
                </button>
                <button type="button" className={styles.klein} onClick={() => setFelder(standard)}>
                  Standard wiederherstellen
                </button>
                <button
                  ref={zahnrad}
                  type="button"
                  className={styles.klein}
                  title="Standard-Problemfelder festlegen"
                  onClick={() => {
                    setHinweis('');
                    setEntwurf(standard);
                  }}
                >
                  <span aria-hidden="true">⚙ </span>Einstellungen
                </button>
              </div>
              {hinweis && (
                <p className={styles.leise} role="status">
                  {hinweis}
                </p>
              )}
            </fieldset>

            {!pruefung.ok && (
              <p role="alert" className={styles.fehlerText}>
                {pruefung.fehler}
              </p>
            )}
            <div className={styles.dialogFuss}>
              <button type="button" className={styles.knopfLeise} onClick={onSchliessen}>
                Abbrechen
              </button>
              <button type="submit" className={styles.knopfHaupt} disabled={!pruefung.ok || leer}>
                Speichern
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
