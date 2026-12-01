import { useState } from 'react';
import { holeVerfuegbar } from '../api/client';
import { FAHRZEUGE, MAX_BESCHWERDEN } from '../gemeinsam/radar';
import type { Einstellungen, Fahrzeug } from '../gemeinsam/typen';
import { EinstellungenDialog, aufwandText, zaehle } from './EinstellungenDialog';
import { fuerStart, zeitraumText, type Auswahl } from './useEinstellungen';
import styles from './Dashboard.module.css';
import zusatz from './Zusatz.module.css';

const bezeichnung = (f: Fahrzeug) => `${f.make} ${f.model} ${f.modelYear}`;
/** Ab dieser Menge fragt das Dashboard vor dem Start nach. */
const WARN_AB = 100;

interface Props {
  auswahl: Auswahl;
  onAuswahl: (a: Auswahl) => void;
  startet: boolean;
  /** Ein Lauf ist noch nicht beendet (auch wenn er auf die Freigabe wartet) */
  aktiv: boolean;
  fehler: string | null;
  onAbrufen: (fahrzeug: Fahrzeug, einstellungen: Einstellungen) => void;
  /** Nach dem Durchlauf schrumpft die Leiste auf eine Zeile. */
  offen: boolean;
  /** Der Durchlauf ist abgeschlossen: Die Leiste zeigt nur noch an und lässt sich (wieder) einklappen. */
  fertig: boolean;
  /** Zahl der Problemfelder, mit denen der aktuelle Lauf gestartet wurde */
  genutzteFelder?: number;
  onOffen: (offen: boolean) => void;
}

/** Auswahl des Fahrzeugs (feste Liste), Einstellungen und Knopf „Neue Beschwerden abrufen“. */
export function AbrufLeiste({ auswahl, onAuswahl, startet, aktiv, fehler, onAbrufen, offen, fertig, genutzteFelder, onOffen }: Props) {
  const laeuft = startet || aktiv;
  // Nach dem Durchlauf geht es nur noch oben über „Neue Auswertung“ weiter.
  const gesperrt = laeuft || fertig;
  const [dialog, setDialog] = useState(false);
  // Rückfrage vor großen Läufen: die Zahl der Beschwerden, oder „unbekannt“, wenn die NHTSA keine Zahlen liefert
  const [rueckfrage, setRueckfrage] = useState<number | 'unbekannt' | null>(null);
  const [prueft, setPrueft] = useState(false);
  const { anzahl, problemfelder } = auswahl.einstellungen;
  const fahrzeug = FAHRZEUGE[auswahl.fahrzeug];
  // Nach dem Durchlauf zählt, womit gelaufen wurde, auch wenn inzwischen ein Feld dazugekommen ist.
  const anzahlFelder = fertig ? (genutzteFelder ?? problemfelder.length) : problemfelder.length;

  const los = () => {
    setRueckfrage(null);
    onAbrufen(fahrzeug, fuerStart(auswahl));
  };

  const pruefeUndStarte = async () => {
    let menge: number | null = anzahl;
    if (auswahl.art === 'zeitraum') {
      setPrueft(true);
      const n = zaehle(await holeVerfuegbar(auswahl.fahrzeug), auswahl.zeitraum);
      setPrueft(false);
      menge = n === null ? null : Math.min(n, MAX_BESCHWERDEN);
    }
    if (menge === null) setRueckfrage('unbekannt');
    else if (menge > WARN_AB) setRueckfrage(menge);
    else los();
  };

  const mengeText = auswahl.art === 'anzahl' ? `die neuesten ${anzahl} Beschwerden` : `alle Beschwerden ${zeitraumText(auswahl.zeitraum)} (höchstens ${MAX_BESCHWERDEN})`;

  if (!offen) {
    return (
      <section className={zusatz.leisteZu} aria-label="Beschwerden abrufen (eingeklappt)">
        <span>
          {bezeichnung(fahrzeug)} · {mengeText} · {anzahlFelder} Problemfelder
        </span>
        <button type="button" className={zusatz.klein} onClick={() => onOffen(true)} aria-expanded="false">
          Fahrzeug und Einstellungen anzeigen
        </button>
      </section>
    );
  }

  return (
    <section className={styles.abruf} aria-label="Beschwerden abrufen">
      <label className={styles.feldGruppe}>
        <span>Fahrzeug</span>
        <select value={auswahl.fahrzeug} onChange={(e) => onAuswahl({ ...auswahl, fahrzeug: Number(e.target.value) })} disabled={gesperrt}>
          {FAHRZEUGE.map((f, i) => (
            <option key={bezeichnung(f)} value={i}>
              {bezeichnung(f)}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={zusatz.knopfLeise} onClick={() => setDialog(true)} disabled={gesperrt}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
        Einstellungen
      </button>
      {!fertig && (
        <button type="button" className={styles.knopfHaupt} disabled={laeuft || prueft} onClick={() => void pruefeUndStarte()}>
          {startet ? 'Wird gestartet …' : prueft ? 'Menge wird geprüft …' : aktiv ? 'Lauf aktiv …' : 'Neue Beschwerden abrufen'}
        </button>
      )}
      {fertig && (
        <button type="button" className={`${zusatz.klein} ${zusatz.einklappen}`} onClick={() => onOffen(false)} aria-expanded="true">
          Einklappen
        </button>
      )}
      <p className={styles.leise}>
        {fertig ? 'Ausgewertet wurden' : 'Ausgewertet werden'} {mengeText} der US-Behörde NHTSA, stellvertretend für interne Kundentickets, mit {anzahlFelder} Problemfeldern.{' '}
        {fertig ? 'Für eine andere Auswahl oben „Neue Auswertung“ wählen.' : 'Zu ändern unter „Einstellungen“.'}
      </p>
      {rueckfrage !== null && !gesperrt && (
        <div className={zusatz.rueckfrage} role="alertdialog" aria-label="Große Menge bestätigen">
          <p>
            {rueckfrage === 'unbekannt' ? (
              <strong>Die Zahl der Beschwerden in diesem Zeitraum ist gerade nicht abrufbar. Es können bis zu {MAX_BESCHWERDEN} sein: {aufwandText(MAX_BESCHWERDEN)}.</strong>
            ) : (
              <>
                <strong>{rueckfrage} Beschwerden sind eine große Menge:</strong> {aufwandText(rueckfrage)}.
              </>
            )} Der Lauf macht kurze Pausen zwischen den Aufrufen. Mehrere große Läufe am Tag können das Tageslimit der kostenlosen Stufe aufbrauchen.
          </p>
          <div className={zusatz.zeile}>
            <button type="button" className={styles.knopfHaupt} onClick={los}>
              Trotzdem starten
            </button>
            <button type="button" className={zusatz.knopfLeise} onClick={() => setRueckfrage(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
      {fehler && (
        <p role="alert" className={styles.sendeFehler}>
          {fehler}
        </p>
      )}
      <EinstellungenDialog
        offen={dialog}
        auswahl={auswahl}
        onSpeichern={(neu) => {
          onAuswahl(neu);
          setRueckfrage(null);
          setDialog(false);
        }}
        onFelder={(neu) => onAuswahl({ ...auswahl, einstellungen: { ...auswahl.einstellungen, problemfelder: neu } })}
        onSchliessen={() => setDialog(false)}
      />
    </section>
  );
}
