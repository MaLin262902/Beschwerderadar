import { useMemo, useState } from 'react';
import { GLOSSAR, GLOSSAR_GRUPPEN, vorkommendeBegriffe } from '../gemeinsam/glossar';
import styles from './Zusatz.module.css';

const norm = (t: string) => t.toLowerCase();

/** Fachbegriffe, die in der aktuellen Auswertung vorkommen. Die Suche geht immer über alle gespeicherten. Zur Orientierung, nicht als geprüfte Definition. */
export function Glossar({ texte }: { texte: string | null }) {
  const [suche, setSuche] = useState('');
  const q = norm(suche.trim());
  const vorhanden = useMemo(() => vorkommendeBegriffe(texte ?? ''), [texte]);
  // Ohne Suchwort nur das Vorkommende, mit Suchwort das ganze Verzeichnis, auch ohne Auswertung.
  const treffer = q ? GLOSSAR.filter((b) => norm(`${b.begriff} ${b.lang ?? ''} ${b.text}`).includes(q)) : vorhanden;

  return (
    <div className={styles.glossar}>
      <h2>Fachbegriffe</h2>
      <p className={styles.hinweis}>
        Zur Orientierung für alle, die nicht täglich mit Fahrzeugtechnik arbeiten. Die Erklärungen sind kurz gehalten und von Hand geschrieben, nicht von der KI. Bitte vor einer Verwendung in der Präsentation prüfen.
      </p>
      <p role="status">
        {q
          ? `${treffer.length} Treffer in allen ${GLOSSAR.length} gespeicherten Begriffen.`
          : texte === null
            ? 'Noch keine Auswertung. Sobald die Probleme gebildet sind, stehen hier die Begriffe, die darin vorkommen.'
            : `${vorhanden.length} Begriffe kommen in der aktuellen Auswertung vor.`}
      </p>
      <label className={styles.feld}>
        <span>Alle {GLOSSAR.length} gespeicherten Begriffe durchsuchen</span>
        <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="z. B. FSD, HUD, OTA" />
      </label>
      {q && treffer.length === 0 && <p>Kein Begriff gefunden.</p>}
      {GLOSSAR_GRUPPEN.map((g) => {
        const liste = treffer.filter((b) => b.gruppe === g);
        if (liste.length === 0) return null;
        return (
          <section key={g} aria-labelledby={`g-${g}`}>
            <h3 id={`g-${g}`}>{g}</h3>
            <dl className={styles.begriffe}>
              {liste.map((b) => (
                <div key={b.begriff}>
                  <dt>
                    {b.begriff}
                    {b.lang && <span className={styles.leise}> · {b.lang}</span>}
                  </dt>
                  <dd>{b.text}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
