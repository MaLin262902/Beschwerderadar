import type { KatalogEintrag } from '../gemeinsam/katalog';
import type { Bewertung, Lauf } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';

const BEWERTUNG_TEXT: Record<Bewertung, string> = {
  erfuellt: 'erfüllt',
  verletzt: 'verletzt',
  unklar: 'unklar',
};

export const HINWEIS_NUR_BESCHREIBUNG = 'nur anhand der Beschreibung bewertet';

/**
 * Alle Vorgaben des Prüfkatalogs mit ihrer Bewertung. Nicht visuell prüfbare Vorgaben tragen immer den Hinweis
 * „nur anhand der Beschreibung bewertet“, unabhängig davon, was die KI geantwortet hat.
 */
export function Pruefumfang({ katalog, lauf }: { katalog: KatalogEintrag[]; lauf: Lauf | null }) {
  const ergebnisse = new Map((lauf?.vorgaben ?? []).map((v) => [v.id, v]));
  return (
    <section className={styles.block} aria-labelledby="umfang-titel">
      <h2 id="umfang-titel" className={styles.blockTitel}>
        Prüfumfang: {katalog.length} Vorgaben
      </h2>
      <table className={styles.tabelle}>
        <thead>
          <tr>
            <th scope="col">Vorgabe</th>
            <th scope="col">Bewertung</th>
            <th scope="col">Grundlage</th>
          </tr>
        </thead>
        <tbody>
          {katalog.map((k) => {
            const e = ergebnisse.get(k.id);
            const nichtVisuell = k.pruefbarkeit === 'nicht-visuell';
            return (
              <tr key={k.id}>
                <th scope="row">
                  {k.vorgabe}
                  {nichtVisuell && <span className={styles.marke}>nicht visuell prüfbar</span>}
                </th>
                <td>
                  {e ? (
                    <span className={styles.bewertung} data-bewertung={e.bewertung}>
                      {BEWERTUNG_TEXT[e.bewertung]}
                    </span>
                  ) : (
                    <span className={styles.leise}>offen</span>
                  )}
                </td>
                <td className={styles.leise}>{nichtVisuell ? HINWEIS_NUR_BESCHREIBUNG : 'am Screenshot'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {lauf?.gesamteindruck && <p className={styles.gesamt}>{lauf.gesamteindruck}</p>}
    </section>
  );
}
