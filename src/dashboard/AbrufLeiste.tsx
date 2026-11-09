import { useState } from 'react';
import { FAHRZEUGE } from '../gemeinsam/radar';
import type { Fahrzeug } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';

const ANDERES = 'anderes';
const bezeichnung = (f: Fahrzeug) => `${f.make} ${f.model} ${f.modelYear}`;

interface Props {
  startet: boolean;
  /** Ein Lauf ist noch nicht beendet (auch wenn er auf die Freigabe wartet) */
  aktiv: boolean;
  fehler: string | null;
  onAbrufen: (fahrzeug: Fahrzeug) => void;
}

/** Auswahl des Fahrzeugs und Knopf „Neue Beschwerden abrufen“. */
export function AbrufLeiste({ startet, aktiv, fehler, onAbrufen }: Props) {
  const laeuft = startet || aktiv;
  const [auswahl, setAuswahl] = useState('0');
  const [eigenes, setEigenes] = useState({ make: '', model: '', modelYear: String(new Date().getFullYear() - 1) });
  const eigenGueltig = eigenes.make.trim() && eigenes.model.trim() && /^\d{4}$/.test(eigenes.modelYear);

  const fahrzeug = (): Fahrzeug | null =>
    auswahl === ANDERES
      ? eigenGueltig ? { make: eigenes.make.trim(), model: eigenes.model.trim(), modelYear: Number(eigenes.modelYear) } : null
      : FAHRZEUGE[Number(auswahl)];

  return (
    <section className={styles.abruf} aria-label="Beschwerden abrufen">
      <label className={styles.feldGruppe}>
        <span>Fahrzeug</span>
        <select value={auswahl} onChange={(e) => setAuswahl(e.target.value)} disabled={laeuft}>
          {FAHRZEUGE.map((f, i) => (
            <option key={bezeichnung(f)} value={i}>
              {bezeichnung(f)}
            </option>
          ))}
          <option value={ANDERES}>Anderes Fahrzeug …</option>
        </select>
      </label>
      {auswahl === ANDERES && (
        <>
          <label className={styles.feldGruppe}>
            <span>Hersteller</span>
            <input value={eigenes.make} onChange={(e) => setEigenes({ ...eigenes, make: e.target.value })} placeholder="z. B. Ford" />
          </label>
          <label className={styles.feldGruppe}>
            <span>Modell</span>
            <input value={eigenes.model} onChange={(e) => setEigenes({ ...eigenes, model: e.target.value })} placeholder="z. B. Mustang Mach-E" />
          </label>
          <label className={styles.feldGruppe}>
            <span>Baujahr</span>
            <input value={eigenes.modelYear} onChange={(e) => setEigenes({ ...eigenes, modelYear: e.target.value })} inputMode="numeric" maxLength={4} />
          </label>
        </>
      )}
      <button
        type="button"
        className={styles.knopfHaupt}
        disabled={laeuft || fahrzeug() === null}
        onClick={() => {
          const f = fahrzeug();
          if (f) onAbrufen(f);
        }}
      >
        {startet ? 'Wird gestartet …' : aktiv ? 'Lauf aktiv …' : 'Neue Beschwerden abrufen'}
      </button>
      <p className={styles.leise}>Die neuesten 50 Beschwerden der US-Behörde NHTSA stehen hier stellvertretend für interne Kundentickets.</p>
      {fehler && (
        <p role="alert" className={styles.sendeFehler}>
          {fehler}
        </p>
      )}
    </section>
  );
}
