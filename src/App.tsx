import { useEffect, useRef, useState } from 'react';
import { n8nStatus, systemStatus, type N8nStatus } from './api/client';
import { Dashboard } from './dashboard/Dashboard';
import { Glossar } from './dashboard/Glossar';
import { DesignSchalter } from './DesignSchalter';
import styles from './App.module.css';

type Ansicht = 'radar' | 'begriffe';

export default function App() {
  const [status, setStatus] = useState<N8nStatus | null>(null);
  const [ansicht, setAnsicht] = useState<Ansicht>('radar');
  const system = systemStatus(status);
  const [texte, setTexte] = useState<string | null>(null);
  const neueAuswertung = useRef<(() => boolean) | null>(null);
  // Der Knopf „Neue Auswertung“ erscheint erst, wenn ein Durchlauf abgeschlossen ist.
  const [durchlaufFertig, setDurchlaufFertig] = useState(false);

  // Den Zustand des Systems alle 5 Sekunden prüfen, damit vor der Demo sichtbar ist, ob alles läuft.
  useEffect(() => {
    let aktiv = true;
    const pruefen = async () => {
      const s = await n8nStatus();
      if (aktiv) setStatus(s);
    };
    void pruefen();
    const id = window.setInterval(pruefen, 5000);
    return () => {
      aktiv = false;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div className={styles.app}>
      <header className={styles.kopf}>
        <div className={styles.marke}>
          <span className={styles.logo} role="img" aria-label="Honberg Motors AG" />
          <div className={styles.markeText}>
            <h1 className={styles.titel}>Honberg Insight</h1>
            <span className={styles.untertitel}>Cockpit- und HMI-Design</span>
          </div>
        </div>
        <nav className={styles.menue} aria-label="Hauptmenü">
          <button type="button" aria-current={ansicht === 'radar' ? 'page' : undefined} onClick={() => setAnsicht('radar')}>
            Auswertung
          </button>
          <button type="button" aria-current={ansicht === 'begriffe' ? 'page' : undefined} onClick={() => setAnsicht('begriffe')}>
            Fachbegriffe
          </button>
          {durchlaufFertig && (
            <button
              type="button"
              className={styles.neu}
              onClick={() => {
                if (neueAuswertung.current?.()) setAnsicht('radar');
              }}
            >
              Neue Auswertung
            </button>
          )}
        </nav>
        <span className={styles.systemTipp}>
          <button type="button" className={styles.system} data-stufe={system.stufe} aria-describedby="system-details">
            <span className={styles.punkt} aria-hidden="true" />
            {system.text}
          </button>
          <span id="system-details" role="tooltip" className={styles.systemDetails}>
            {system.zeilen.length === 0 && <span>Wird geprüft …</span>}
            {system.zeilen.map((z) => (
              <span key={z.name} data-ok={z.ok === null ? 'offen' : String(z.ok)}>
                <strong>{z.name}</strong> {z.text}
              </span>
            ))}
          </span>
        </span>
        <DesignSchalter />
      </header>
      <main className={styles.haupt}>
        {/* Die Auswertung bleibt eingebunden, damit ein laufender Lauf beim Wechsel zu den Fachbegriffen nicht verloren geht. */}
        <div hidden={ansicht !== 'radar'}>
          <Dashboard neuRef={neueAuswertung} onTexte={setTexte} onFertig={setDurchlaufFertig} />
        </div>
        {ansicht === 'begriffe' && <Glossar texte={texte} />}
      </main>
    </div>
  );
}
