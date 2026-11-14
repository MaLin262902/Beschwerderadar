import { useState } from 'react';
import { FAHRZEUGE } from '../gemeinsam/radar';
import type { Einstellungen, Fahrzeug } from '../gemeinsam/typen';
import { EinstellungenDialog, aufwandText } from './EinstellungenDialog';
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
}

/** Auswahl des Fahrzeugs (feste Liste), Einstellungen und Knopf „Neue Beschwerden abrufen“. */
export function AbrufLeiste({ auswahl, onAuswahl, startet, aktiv, fehler, onAbrufen }: Props) {
  const laeuft = startet || aktiv;
  const [dialog, setDialog] = useState(false);
  const [rueckfrage, setRueckfrage] = useState(false);
  const { anzahl, problemfelder } = auswahl.einstellungen;
  const fahrzeug = FAHRZEUGE[auswahl.fahrzeug];

  const los = () => {
    setRueckfrage(false);
    onAbrufen(fahrzeug, fuerStart(auswahl));
  };

  return (
    <section className={styles.abruf} aria-label="Beschwerden abrufen">
      <label className={styles.feldGruppe}>
        <span>Fahrzeug</span>
        <select value={auswahl.fahrzeug} onChange={(e) => onAuswahl({ ...auswahl, fahrzeug: Number(e.target.value) })} disabled={laeuft}>
          {FAHRZEUGE.map((f, i) => (
            <option key={bezeichnung(f)} value={i}>
              {bezeichnung(f)}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={zusatz.knopfLeise} onClick={() => setDialog(true)} disabled={laeuft}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
        Einstellungen
      </button>
      <button
        type="button"
        className={styles.knopfHaupt}
        disabled={laeuft}
        onClick={() => {
          if (anzahl > WARN_AB) setRueckfrage(true);
          else los();
        }}
      >
        {startet ? 'Wird gestartet …' : aktiv ? 'Lauf aktiv …' : 'Neue Beschwerden abrufen'}
      </button>
      <p className={styles.leise}>
        Bis zu {anzahl} Beschwerden {zeitraumText(auswahl.zeitraum)} der US-Behörde NHTSA stehen hier stellvertretend für interne Kundentickets, {problemfelder.length} Problemfelder. Zu ändern unter „Einstellungen“.
      </p>
      {rueckfrage && !laeuft && (
        <div className={zusatz.rueckfrage} role="alertdialog" aria-label="Große Menge bestätigen">
          <p>
            <strong>{anzahl} Beschwerden sind eine große Menge:</strong> {aufwandText(anzahl)}. Der Lauf macht kurze Pausen zwischen den Aufrufen. Mehrere große Läufe am Tag können das Tageslimit der kostenlosen Stufe aufbrauchen.
          </p>
          <div className={zusatz.zeile}>
            <button type="button" className={styles.knopfHaupt} onClick={los}>
              Trotzdem starten
            </button>
            <button type="button" className={zusatz.knopfLeise} onClick={() => setRueckfrage(false)}>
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
        onSpeichern={(e, z) => {
          onAuswahl({ ...auswahl, einstellungen: e, zeitraum: z });
          setDialog(false);
        }}
        onSchliessen={() => setDialog(false)}
      />
    </section>
  );
}
