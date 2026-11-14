import type { Fahrzeug, Rueckruf } from '../gemeinsam/typen';
import styles from './Zusatz.module.css';

const PORTAL = 'https://www.nhtsa.gov/recalls';
const ZEIGEN = 3;
const datum = (iso: string) => (iso ? new Date(iso).toLocaleDateString('de-DE') : '');

/** Offizielle Rückrufe der NHTSA zum Fahrzeug, mit Link zum Rückrufportal der Behörde. */
const zeile = (r: Rueckruf) => (
  <li key={r.kampagne}>
    <p>
      <a href={r.url} target="_blank" rel="noopener noreferrer">{r.kampagne.slice(0, 6)}</a> · {datum(r.datum)} · {r.komponente}
    </p>
    <p className={styles.leise}>{r.zusammenfassung.length > 280 ? r.zusammenfassung.slice(0, 280).trimEnd() + ' …' : r.zusammenfassung}</p>
  </li>
);

export function RueckrufKarte({ fahrzeug, rueckrufe, status }: { fahrzeug: Fahrzeug; rueckrufe: Rueckruf[] | null; status: 'ok' | 'fehler' | null }) {
  return (
    <section className={styles.karte} aria-labelledby="rueckrufe-titel">
      <h2 id="rueckrufe-titel">Rückrufe zu diesem Fahrzeug</h2>
      {status === 'fehler' && <p className={styles.warnung}>Die Rückrufe konnten von der NHTSA nicht abgerufen werden. Im Portal der Behörde sind sie trotzdem einsehbar.</p>}
      {status === 'ok' && rueckrufe && (
        <p className={styles.leise}>
          {rueckrufe.length === 0 ? 'Die NHTSA führt für dieses Fahrzeug keine Rückrufe.' : `${rueckrufe.length} offizielle ${rueckrufe.length === 1 ? 'Rückruf' : 'Rückrufe'} laut NHTSA, neueste zuerst.`} Rückrufe sind Sicherheitsmängel, die der Hersteller beheben muss. Sie sind unabhängig von den Beschwerden.
        </p>
      )}
      {rueckrufe && rueckrufe.length > 0 && (
        <>
          <ul className={styles.rueckrufListe}>{rueckrufe.slice(0, ZEIGEN).map(zeile)}</ul>
          {rueckrufe.length > ZEIGEN && (
            <details>
              <summary className={styles.leise}>Alle {rueckrufe.length} Rückrufe anzeigen</summary>
              <ul className={styles.rueckrufListe}>{rueckrufe.slice(ZEIGEN).map(zeile)}</ul>
            </details>
          )}
        </>
      )}
      <p>
        <a className={styles.knopfLeise} href={PORTAL} target="_blank" rel="noopener noreferrer">
          Offizielles Rückrufportal der NHTSA öffnen
        </a>
        <span className={styles.leise}> (dort nach {fahrzeug.make} {fahrzeug.model} {fahrzeug.modelYear} suchen)</span>
      </p>
    </section>
  );
}
