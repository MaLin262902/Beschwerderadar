import { useEffect, useState } from 'react';
import { n8nStatus, n8nText, type N8nStatus } from './api/client';
import { Dashboard } from './dashboard/Dashboard';
import styles from './App.module.css';

export default function App() {
  const [status, setStatus] = useState<N8nStatus | null>(null);
  const n8n = n8nText(status);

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
    <div className={styles.app}>
      <header className={styles.kopf}>
        <div className={styles.marke}>
          <h1 className={styles.titel}>Beschwerde-Radar</h1>
          <span className={styles.untertitel}>Honberg Motors · HMI-Entwicklung</span>
        </div>
        <span className={styles.n8n} data-stufe={n8n.stufe}>
          n8n: {n8n.text}
        </span>
      </header>
      <main className={styles.haupt}>
        <Dashboard />
      </main>
    </div>
  );
}
