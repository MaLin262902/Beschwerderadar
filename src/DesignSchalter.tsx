import { useEffect, useState } from 'react';
import styles from './App.module.css';

/** Derselbe Schlüssel steht in index.html, damit die Seite gleich im gemerkten Design erscheint. */
const SCHLUESSEL = 'honberg-insight-design';

const Sonne = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

const Mond = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
  </svg>
);

/** Schiebeschalter zwischen Tag (Sonne) und Nacht (Mond). Voreinstellung ist Nacht. */
export function DesignSchalter() {
  const [tag, setTag] = useState(() => document.documentElement.dataset.theme === 'hell');

  useEffect(() => {
    if (tag) document.documentElement.dataset.theme = 'hell';
    else delete document.documentElement.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tag ? '#ffffff' : '#0d1014');
    try {
      window.localStorage.setItem(SCHLUESSEL, tag ? 'hell' : 'nacht');
    } catch {
      /* ohne Speicher gilt die Wahl bis zum Neuladen */
    }
  }, [tag]);

  return (
    <button type="button" role="switch" aria-checked={!tag} aria-label="Nachtmodus" title={tag ? 'Zum Nachtmodus wechseln' : 'Zum Tagmodus wechseln'} className={styles.design} onClick={() => setTag(!tag)}>
      <span className={styles.schieber} aria-hidden="true" />
      <span data-aktiv={tag ? 'ja' : undefined}>
        <Sonne />
      </span>
      <span data-aktiv={tag ? undefined : 'ja'}>
        <Mond />
      </span>
    </button>
  );
}
