import { useEffect, useRef, useState } from 'react';
import type { VerlaufEintrag } from '../gemeinsam/typen';
import styles from './Zusatz.module.css';

const uhrzeit = (iso: string) => new Date(iso).toLocaleTimeString('de-DE');

/**
 * Kleines Fenster mit dem Ereignisprotokoll: was gerade im System läuft. Die Zeiten setzt der Dashboard-Server, wenn die Meldung
 * ankommt. Anfragen und Antworten von Gemini stehen nur im aufklappbaren Detail.
 */
export function Systemfenster({ verlauf, laeuft }: { verlauf: VerlaufEintrag[]; laeuft: boolean }) {
  const liste = useRef<HTMLOListElement>(null);
  const [offen, setOffen] = useState(true);
  const letzte = verlauf.at(-1);

  // Neue Zeilen unten zeigen, solange man nicht gerade etwas aufgeklappt gelesen hat.
  useEffect(() => {
    const el = liste.current;
    if (el && !el.querySelector('details[open]')) el.scrollTop = el.scrollHeight;
  }, [verlauf.length]);

  return (
    <section className={styles.system} aria-label="Systemfenster">
      <header className={styles.systemKopf}>
        <h2>Systemfenster</h2>
        <span className={styles.leise} aria-live="polite">
          {laeuft && letzte ? `Jetzt: ${letzte.text}` : letzte ? 'Lauf beendet' : 'Noch kein Lauf'}
        </span>
        <button type="button" className={styles.klein} onClick={() => setOffen(!offen)} aria-expanded={offen}>
          {offen ? 'Einklappen' : 'Ausklappen'}
        </button>
      </header>
      {offen && (
        <ol ref={liste} className={styles.systemListe}>
          {verlauf.length === 0 && <li className={styles.leise}>Hier erscheint, was gerade läuft, sobald ein Abruf gestartet ist.</li>}
          {verlauf.map((v, i) => (
            <li key={i} className={styles.systemZeile}>
              <time dateTime={v.zeit}>{uhrzeit(v.zeit)}</time>
              <div>
                <span>{v.text}</span>
                {v.detail && (
                  <details className={styles.systemDetail}>
                    <summary>Details</summary>
                    {v.detail.map((d) => (
                      <div key={d.titel}>
                        <strong>{d.titel}</strong>
                        <pre>{d.text}</pre>
                      </div>
                    ))}
                  </details>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
