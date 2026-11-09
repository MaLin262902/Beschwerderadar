import { KATEGORIEN, KEIN_BEDIENPROBLEM } from '../gemeinsam/radar';
import type { Buendel, Entscheidungswert } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';

/** Kategorien, die die Ingenieurin zuweisen darf (ohne „Kein Bedienproblem“; das wäre ein Verwerfen). */
const WAEHLBAR = KATEGORIEN.filter((k) => k !== KEIN_BEDIENPROBLEM);

const datum = (iso: string) => new Date(iso).toLocaleDateString('de-DE');

export interface BuendelEntscheidung {
  entscheidung?: Entscheidungswert;
  kategorie?: string;
}

interface Props {
  buendel: Buendel;
  nummer: number;
  stand: BuendelEntscheidung;
  gesperrt: boolean;
  onEntscheiden: (wert: Entscheidungswert) => void;
  onKategorie: (kategorie: string) => void;
}

export function BuendelKarte({ buendel: b, nummer, stand, gesperrt, onEntscheiden, onKategorie }: Props) {
  const kategorie = stand.kategorie ?? b.kategorie;
  const geaendert = kategorie !== b.kategorie;
  const kennung = `b-${b.id}`;
  return (
    <article className={styles.buendel} data-entscheidung={stand.entscheidung} data-unfall={b.mitUnfall > 0 ? 'ja' : 'nein'} aria-labelledby={kennung}>
      <header className={styles.buendelKopf}>
        <span className={styles.nummer} aria-hidden="true">{nummer}</span>
        <h3 id={kennung} className={styles.buendelTitel}>{b.label}</h3>
        <span className={styles.anzahl}>{b.anzahl} {b.anzahl === 1 ? 'Beschwerde' : 'Beschwerden'}</span>
        {b.mitUnfall > 0 && (
          <span className={styles.unfall} title="Laut NHTSA-Feldern Unfall, Verletzte oder Tote. Von der KI nicht geschätzt.">
            {b.mitUnfall} mit Unfall oder Verletzten
          </span>
        )}
      </header>

      <label className={styles.kategorieFeld}>
        <span>Kategorie{geaendert ? ' (geändert)' : ''}</span>
        <select value={kategorie} disabled={gesperrt} onChange={(e) => onKategorie(e.target.value)} data-geaendert={geaendert}>
          {WAEHLBAR.map((k) => (
            <option key={k} value={k}>
              {k}
              {k === b.kategorie ? ' (Vorschlag der KI)' : ''}
            </option>
          ))}
        </select>
      </label>

      <h4 className={styles.unterTitel}>Zusammenfassung der Beschwerden (Deutsch, von der KI)</h4>
      <ul className={styles.kurz}>
        {b.beschwerden.slice(0, 3).map((x) => (
          <li key={x.odiNumber}>{x.kurzfassung}</li>
        ))}
        {b.beschwerden.length > 3 && <li className={styles.leise}>und {b.beschwerden.length - 3} weitere, siehe Originaltexte</li>}
      </ul>

      <details className={styles.originale}>
        <summary>Originaltexte der NHTSA ({b.beschwerden.length})</summary>
        <ul>
          {b.beschwerden.map((x) => (
            <li key={x.odiNumber}>
              <p className={styles.originalKopf}>
                <strong>NHTSA {x.odiNumber}</strong> · eingegangen {datum(x.eingegangen)}
                {(x.unfall || x.verletzte > 0 || x.tote > 0) && (
                  <span className={styles.unfallKlein}>
                    {[x.unfall ? 'Unfall' : '', x.verletzte > 0 ? `${x.verletzte} Verletzte` : '', x.tote > 0 ? `${x.tote} Tote` : ''].filter(Boolean).join(', ')}
                  </span>
                )}
              </p>
              <p className={styles.originalText} lang="en">{x.original}</p>
              <p className={styles.leise}>KI-Begründung: {x.begruendung}</p>
            </li>
          ))}
        </ul>
      </details>

      <footer className={styles.befundFuss}>
        <span className={styles.abstand} />
        <button type="button" className={styles.knopfBestaetigen} aria-pressed={stand.entscheidung === 'bestaetigt'} disabled={gesperrt} onClick={() => onEntscheiden('bestaetigt')}>
          Bestätigen
        </button>
        <button type="button" className={styles.knopfVerwerfen} aria-pressed={stand.entscheidung === 'verworfen'} disabled={gesperrt} onClick={() => onEntscheiden('verworfen')}>
          Verwerfen
        </button>
      </footer>
    </article>
  );
}
