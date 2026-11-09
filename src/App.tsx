import { useEffect, useMemo, useState } from 'react';
import { n8nStatus, n8nText, type N8nStatus } from './api/client';
import { cards } from './cockpit/data/cards';
import { SimProvider } from './cockpit/sim/SimContext';
import { KartenProvider } from './cockpit/state/cockpitState';
import { Dashboard } from './dashboard/Dashboard';
import { baueKatalog } from './gemeinsam/katalog';
import { Labor } from './pruefung/Labor';
import styles from './App.module.css';

type Ansicht = 'labor' | 'dashboard';

export default function App() {
  const vorschau = useMemo(() => new URLSearchParams(window.location.search).has('vorschau'), []);
  // Die Lauf-ID steht in der Adresse (?lauf=…), damit ein Neuladen der Seite den laufenden Lauf nicht verliert.
  const [runId, setRunId] = useState<string | null>(() => new URLSearchParams(window.location.search).get('lauf'));
  const [ansicht, setAnsicht] = useState<Ansicht>(vorschau || runId ? 'dashboard' : 'labor');
  const [status, setStatus] = useState<N8nStatus | null>(null);
  const n8n = n8nText(status);
  const katalog = useMemo(() => baueKatalog(cards), []);

  // Erreichbarkeit von n8n alle 5 Sekunden prüfen, damit vor der Demo sichtbar ist, ob alles läuft.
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
    <KartenProvider>
      <SimProvider>
        <div className={styles.app}>
          <header className={styles.kopf}>
            <div className={styles.marke}>
              <h1 className={styles.titel}>Invertix Review Pipeline</h1>
              <span className={styles.untertitel}>Honberg Motors · HMI-Entwicklung</span>
            </div>
            <nav className={styles.nav} aria-label="Ansicht">
              <button type="button" aria-current={ansicht === 'labor' ? 'page' : undefined} onClick={() => setAnsicht('labor')}>
                Cockpit Lab
              </button>
              <button type="button" aria-current={ansicht === 'dashboard' ? 'page' : undefined} onClick={() => setAnsicht('dashboard')}>
                Dashboard
              </button>
            </nav>
            <span className={styles.n8n} data-stufe={n8n.stufe}>
              n8n: {n8n.text}
            </span>
          </header>

          <main className={styles.haupt}>
            {/* Das Lab bleibt eingehängt, damit der Cockpit-Zustand beim Wechsel zum Dashboard erhalten bleibt. */}
            <div hidden={ansicht !== 'labor'}>
              <Labor
                n8n={n8n}
                onGestartet={(id) => {
                  window.history.replaceState(null, '', `?lauf=${encodeURIComponent(id)}`);
                  setRunId(id);
                  setAnsicht('dashboard');
                }}
              />
            </div>
            {ansicht === 'dashboard' && (
              <Dashboard runId={runId} katalog={katalog} vorschau={vorschau} zumLabor={() => setAnsicht('labor')} />
            )}
          </main>
        </div>
      </SimProvider>
    </KartenProvider>
  );
}
