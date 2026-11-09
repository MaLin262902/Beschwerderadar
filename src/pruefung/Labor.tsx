import { useMemo, useState } from 'react';
import { starteLauf } from '../api/client';
import { Cockpit } from '../cockpit/Cockpit/Cockpit';
import { Strasse } from '../cockpit/Strasse/Strasse';
import { deriveCockpit, zaehleInvertierte } from '../cockpit/effects/deriveCockpit';
import { useKarten } from '../cockpit/state/cockpitState';
import { cockpitScreenshot } from './screenshot';
import styles from './Labor.module.css';

interface Props {
  /** Wird nach erfolgreichem Start mit der Lauf-ID aufgerufen; das Dashboard übernimmt. */
  onGestartet: (runId: string) => void;
  n8n: { text: string; stufe: 'unbekannt' | 'gut' | 'warnung' };
}

const STANDARD_BESCHREIBUNG = 'Cockpit-Entwurf eines Elektrofahrzeugs. ';

/** Cockpit Lab: Vorgaben einstellen, Beschreibung schreiben, Entwurf prüfen lassen. */
export function Labor({ onGestartet, n8n }: Props) {
  const { karten, zustaende, umschalten, allesInvertieren, allesKorrigieren } = useKarten();
  const modell = useMemo(() => deriveCockpit(karten, zustaende), [karten, zustaende]);
  const [beschreibung, setBeschreibung] = useState(STANDARD_BESCHREIBUNG);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const invertiert = zaehleInvertierte(karten, zustaende);

  const pruefen = async () => {
    setFehler(null);
    if (beschreibung.trim().length < 10) {
      setFehler('Bitte eine kurze Beschreibung des Entwurfs schreiben (mindestens 10 Zeichen).');
      return;
    }
    setLaeuft(true);
    try {
      const bild = await cockpitScreenshot();
      const runId = `lauf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await starteLauf({
        runId,
        bild,
        beschreibung: beschreibung.trim(),
        eingebaut: karten.filter((k) => zustaende[k.id] === 'invertiert').map((k) => k.id),
      });
      onGestartet(runId);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <div className={styles.labor}>
      <div className={styles.buehne}>
        <Strasse />
        <Cockpit modell={modell} />
      </div>

      <div className={styles.unten}>
        <section className={styles.vorgaben} aria-labelledby="vorgaben-titel">
          <div className={styles.vorgabenKopf}>
            <h2 id="vorgaben-titel">Gestaltungsvorgaben ({invertiert} von {karten.length} invertiert)</h2>
            <div className={styles.knoepfe}>
              <button type="button" className={styles.knopf} onClick={allesInvertieren}>
                Alles invertieren
              </button>
              <button type="button" className={styles.knopf} onClick={allesKorrigieren}>
                Alles korrigieren
              </button>
            </div>
          </div>
          <ul className={styles.liste}>
            {karten.map((k) => {
              const inv = zustaende[k.id] === 'invertiert';
              return (
                <li key={k.id}>
                  <button
                    type="button"
                    className={styles.vorgabe}
                    data-zustand={inv ? 'invertiert' : 'korrekt'}
                    aria-pressed={inv}
                    onClick={() => umschalten(k.id)}
                  >
                    <span className={styles.vorgabeName}>{k.vorgabe}</span>
                    <span className={styles.vorgabeZustand}>{inv ? 'invertiert' : 'korrekt'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.pruefen} aria-labelledby="pruefen-titel">
          <h2 id="pruefen-titel">Entwurf prüfen</h2>
          <label className={styles.feld}>
            <span>Beschreibung des Entwurfs</span>
            <textarea
              value={beschreibung}
              onChange={(e) => setBeschreibung(e.target.value)}
              rows={5}
              placeholder="Was soll die KI über den Entwurf wissen? Beschreibe auch Töne und Ansagen."
            />
          </label>
          <p className={styles.hinweis}>
            Töne und Ansagen sind im Bild nicht zu sehen. Sie werden nur anhand dieser Beschreibung bewertet.
          </p>
          <button type="button" className={styles.haupt} onClick={pruefen} disabled={laeuft}>
            {laeuft ? 'Screenshot wird erstellt und gesendet …' : 'Entwurf prüfen'}
          </button>
          <p className={styles.status} data-stufe={n8n.stufe}>
            n8n: {n8n.text}
          </p>
          {fehler && (
            <p role="alert" className={styles.fehler}>
              {fehler}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
