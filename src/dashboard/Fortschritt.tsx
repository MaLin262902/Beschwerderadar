import { SCHRITTE, type Lauf, type SchrittStatus } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';

const STATUS_TEXT: Record<SchrittStatus, string> = {
  offen: 'wartet',
  laeuft: 'läuft',
  fertig: 'erledigt',
  fehler: 'Fehler',
  uebersprungen: 'übersprungen',
};

/** Die sieben Schritte des Workflows. „Wartet auf Freigabe“ ist der Schritt, in dem der Mensch entscheidet. */
export function Fortschritt({ lauf }: { lauf: Lauf | null }) {
  return (
    <ol className={styles.schritte} aria-label="Fortschritt des Workflows">
      {SCHRITTE.map((s, i) => {
        const status: SchrittStatus = lauf?.schritte[s.id] ?? 'offen';
        const wartet = s.id === 'freigabe' && status === 'laeuft' && lauf?.warteAufFreigabe;
        const titel = s.id === 'freigabe' && status === 'laeuft' ? 'Wartet auf Freigabe' : s.titel;
        return (
          <li key={s.id} className={styles.schritt} data-status={status} data-wartet={wartet ? 'true' : undefined}>
            <span className={styles.schrittNr} aria-hidden="true">
              {status === 'fertig' ? '✓' : status === 'fehler' ? '!' : i + 1}
            </span>
            <span className={styles.schrittTitel}>{titel}</span>
            <span className={styles.schrittStatus}>{wartet ? 'Entscheidung nötig' : STATUS_TEXT[status]}</span>
          </li>
        );
      })}
    </ol>
  );
}
