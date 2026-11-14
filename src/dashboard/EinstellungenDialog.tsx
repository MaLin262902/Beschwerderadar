import { useEffect, useRef, useState } from 'react';
import { ANZAHL_STUFEN, MAX_BESCHWERDEN, MAX_PROBLEMFELDER, MIN_BESCHWERDEN, STANDARD_PROBLEMFELDER, pruefeEinstellungen, schaetzeAufwand } from '../gemeinsam/radar';
import type { Einstellungen } from '../gemeinsam/typen';
import styles from './Zusatz.module.css';

/** Text zur Schätzung, die vor dem Start und im Dialog steht. */
export function aufwandText(anzahl: number): string {
  const a = schaetzeAufwand(anzahl);
  const minuten = Math.max(1, Math.round(a.sekunden / 60));
  return `etwa ${a.aufrufe} Aufrufe an Gemini, rund ${minuten} ${minuten === 1 ? 'Minute' : 'Minuten'}`;
}

interface Props {
  offen: boolean;
  einstellungen: Einstellungen;
  onSpeichern: (e: Einstellungen) => void;
  onSchliessen: () => void;
}

/** Menge der Beschwerden und Problemfelder festlegen. Gilt für den nächsten Abruf und wird im Browser gemerkt. */
export function EinstellungenDialog({ offen, einstellungen, onSpeichern, onSchliessen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [anzahl, setAnzahl] = useState(String(einstellungen.anzahl));
  const [felder, setFelder] = useState<string[]>(einstellungen.problemfelder);

  // Beim Öffnen mit dem gespeicherten Stand beginnen, damit „Abbrechen“ nichts hinterlässt.
  useEffect(() => {
    if (offen) {
      setAnzahl(String(einstellungen.anzahl));
      setFelder(einstellungen.problemfelder);
      if (!dialog.current?.open) dialog.current?.showModal();
    } else if (dialog.current?.open) {
      dialog.current.close();
    }
  }, [offen, einstellungen]);

  const pruefung = pruefeEinstellungen({ anzahl: Number(anzahl), problemfelder: felder.map((f) => f.trim()) });
  const zahl = Number(anzahl);
  const gross = Number.isInteger(zahl) && zahl > 100;

  return (
    <dialog ref={dialog} className={styles.dialog} onClose={onSchliessen} onCancel={onSchliessen} aria-labelledby="einst-titel">
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (pruefung.ok) onSpeichern(pruefung.einstellungen);
        }}
      >
        <h2 id="einst-titel">Einstellungen</h2>
        <p className={styles.leise}>Gelten für den nächsten Abruf und bleiben in diesem Browser gespeichert.</p>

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
          {Number.isInteger(zahl) && zahl >= MIN_BESCHWERDEN && zahl <= MAX_BESCHWERDEN && (
            <p className={gross ? styles.warnung : styles.leise} role="status">
              {gross ? 'Achtung: ' : ''}
              {aufwandText(zahl)}.{gross ? ' Die kostenlose Stufe von Gemini hat Tageslimits. Große Mengen können sie aufbrauchen und den Lauf verlängern.' : ''}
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
          <button type="submit" className={styles.knopfHaupt} disabled={!pruefung.ok}>
            Speichern
          </button>
        </div>
      </form>
    </dialog>
  );
}
