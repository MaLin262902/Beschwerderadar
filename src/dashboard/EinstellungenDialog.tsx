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
  schaetzeAufwand,
} from '../gemeinsam/radar';
import type { Einstellungen } from '../gemeinsam/typen';
import { grenzen, type Auswahl, type Zeitraum } from './useEinstellungen';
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
function zaehle(v: Verfuegbar | null, z: Zeitraum): number | null {
  if (!v) return null;
  const g = grenzen(z);
  return v.tage.filter((t) => (!g.von || t >= g.von) && (!g.bis || t <= g.bis)).length;
}

interface Props {
  offen: boolean;
  auswahl: Auswahl;
  onSpeichern: (einstellungen: Einstellungen, zeitraum: Zeitraum) => void;
  onSchliessen: () => void;
}

/** Zeitraum, Menge der Beschwerden und Problemfelder festlegen. Gilt für den nächsten Abruf und wird im Browser gemerkt. */
export function EinstellungenDialog({ offen, auswahl, onSpeichern, onSchliessen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [anzahl, setAnzahl] = useState(String(auswahl.einstellungen.anzahl));
  const [felder, setFelder] = useState<string[]>(auswahl.einstellungen.problemfelder);
  const [zeitraum, setZeitraum] = useState<Zeitraum>(auswahl.zeitraum);
  const [verfuegbar, setVerfuegbar] = useState<Verfuegbar | null>(null);
  const [laedt, setLaedt] = useState(false);
  const fahrzeug = FAHRZEUGE[auswahl.fahrzeug];

  // Beim Öffnen mit dem gespeicherten Stand beginnen, damit „Abbrechen“ nichts hinterlässt, und die Zahlen der NHTSA holen.
  useEffect(() => {
    if (!offen) {
      if (dialog.current?.open) dialog.current.close();
      return;
    }
    setAnzahl(String(auswahl.einstellungen.anzahl));
    setFelder(auswahl.einstellungen.problemfelder);
    setZeitraum(auswahl.zeitraum);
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

  const g = grenzen(zeitraum);
  const pruefung = pruefeEinstellungen({ anzahl: Number(anzahl), problemfelder: felder.map((f) => f.trim()), ...g });
  const zahl = Number(anzahl);
  const imZeitraum = zaehle(verfuegbar, zeitraum);
  // Wie viele Beschwerden der Lauf tatsächlich bekommt: die gewählte Menge, höchstens so viele, wie es im Zeitraum gibt.
  const wirksam = Number.isInteger(zahl) ? (imZeitraum === null ? zahl : Math.min(zahl, imZeitraum)) : 0;
  const gross = wirksam > 100;
  const leer = imZeitraum === 0;

  const option = (z: Zeitraum, name: string) => {
    const n = zaehle(verfuegbar, z);
    return (
      <label className={styles.option}>
        <input
          type="radio"
          name="zeitraum"
          checked={zeitraum.art === z.art && (z.art !== 'monate' || (zeitraum.art === 'monate' && zeitraum.monate === z.monate))}
          onChange={() => setZeitraum(z)}
        />
        <span>
          {name}
          {n !== null && <span className={styles.leise}> ({n.toLocaleString('de-DE')} Beschwerden)</span>}
        </span>
      </label>
    );
  };

  return (
    <dialog ref={dialog} className={styles.dialog} onClose={onSchliessen} onCancel={onSchliessen} aria-labelledby="einst-titel">
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (pruefung.ok && !leer) {
            const { von: _v, bis: _b, ...ohneGrenzen } = pruefung.einstellungen;
            onSpeichern(ohneGrenzen, zeitraum);
          }
        }}
      >
        <h2 id="einst-titel">Einstellungen</h2>
        <p className={styles.leise}>Gelten für den nächsten Abruf und bleiben in diesem Browser gespeichert.</p>

        <fieldset className={styles.gruppe}>
          <legend>Zeitraum der Beschwerden</legend>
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
          <div className={styles.optionen}>
            {option({ art: 'alle' }, 'Alle verfügbaren (die neuesten zuerst)')}
            {ZEITRAUM_MONATE.map((m) => (
              <div key={m}>{option({ art: 'monate', monate: m }, `Letzte ${m} Monate (seit ${tagDe(monateZurueck(new Date(), m))})`)}</div>
            ))}
            {option(zeitraum.art === 'eigen' ? zeitraum : { art: 'eigen', von: monateZurueck(new Date(), 12), bis: new Date().toISOString().slice(0, 10) }, 'Eigener Zeitraum')}
          </div>
          {zeitraum.art === 'eigen' && (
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
          {leer && <p className={styles.fehlerText}>In diesem Zeitraum hat die NHTSA keine Beschwerden. Bitte einen größeren Zeitraum wählen.</p>}
        </fieldset>

        <fieldset className={styles.gruppe}>
          <legend>Menge der Beschwerden</legend>
          <div className={styles.stufen} role="group" aria-label="Feste Mengen">
            {ANZAHL_STUFEN.map((n) => (
              <button key={n} type="button" className={styles.stufe} aria-pressed={Number(anzahl) === n} onClick={() => setAnzahl(String(n))}>
                {n}
              </button>
            ))}
          </div>
          <label className={styles.feld}>
            <span>oder eigene Zahl ({MIN_BESCHWERDEN} bis {MAX_BESCHWERDEN})</span>
            <input type="number" min={MIN_BESCHWERDEN} max={MAX_BESCHWERDEN} step={1} value={anzahl} onChange={(e) => setAnzahl(e.target.value)} inputMode="numeric" />
          </label>
          {Number.isInteger(zahl) && zahl >= MIN_BESCHWERDEN && zahl <= MAX_BESCHWERDEN && !leer && (
            <p className={gross ? styles.warnung : styles.leise} role="status">
              {imZeitraum !== null && imZeitraum < zahl ? `Im gewählten Zeitraum gibt es nur ${imZeitraum.toLocaleString('de-DE')} Beschwerden, genutzt werden alle. ` : ''}
              {gross ? 'Achtung: ' : ''}
              {aufwandText(wirksam)}.{gross ? ' Der Lauf macht zwischen den Aufrufen kurze Pausen, damit die Minutengrenze hält. Mehrere große Läufe am Tag können das Tageslimit aufbrauchen.' : ''}
            </p>
          )}
        </fieldset>

        <fieldset className={styles.gruppe}>
          <legend>Problemfelder (höchstens {MAX_PROBLEMFELDER})</legend>
          <p className={styles.leise}>In diese Felder ordnet die KI die Beschwerden ein. Fehlt ein passendes, darf sie ein neues vorschlagen. Der Vorschlag wird bei der Freigabe angezeigt und von Ihnen bestätigt.</p>
          <ul className={styles.felder}>
            {felder.map((f, i) => (
              <li key={i}>
                <input aria-label={`Problemfeld ${i + 1}`} value={f} maxLength={60} onChange={(e) => setFelder(felder.map((x, k) => (k === i ? e.target.value : x)))} />
                <button type="button" className={styles.klein} onClick={() => setFelder(felder.filter((_, k) => k !== i))} disabled={felder.length <= 1} aria-label={`Problemfeld ${i + 1} entfernen`}>
                  Entfernen
                </button>
              </li>
            ))}
          </ul>
          <div className={styles.zeile}>
            <button type="button" className={styles.klein} onClick={() => setFelder([...felder, ''])} disabled={felder.length >= MAX_PROBLEMFELDER}>
              Problemfeld hinzufügen
            </button>
            <button type="button" className={styles.klein} onClick={() => setFelder(STANDARD_PROBLEMFELDER)}>
              Standard wiederherstellen
            </button>
          </div>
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
      </form>
    </dialog>
  );
}
