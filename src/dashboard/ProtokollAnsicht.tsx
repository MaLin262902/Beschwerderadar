import { REFERENZFALL } from '../gemeinsam/referenzfall';
import type { KatalogEintrag } from '../gemeinsam/katalog';
import type { Protokoll } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';

function herunterladen(p: Protokoll) {
  const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pruefprotokoll-${p.runId}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const ENTSCHEIDUNG_TEXT = { bestaetigt: 'bestätigt', verworfen: 'verworfen' } as const;

export function ProtokollAnsicht({ protokoll: p, katalog, datei }: { protokoll: Protokoll; katalog: KatalogEintrag[]; datei: string | null }) {
  const name = (id: string) => katalog.find((k) => k.id === id)?.vorgabe ?? id;
  const liste = (ids: string[]) => (ids.length ? ids.map(name).join(', ') : 'keine');
  const a = p.abgleich;
  return (
    <section className={styles.block} aria-labelledby="protokoll-titel">
      <h2 id="protokoll-titel" className={styles.blockTitel}>
        Prüfprotokoll
      </h2>
      <p className={styles.leise}>
        Lauf {p.runId} · erstellt {new Date(p.erstellt).toLocaleString('de-DE')} · Modell {p.modell}
      </p>
      <p>
        {p.zusammenfassung.befunde} Befunde: {p.zusammenfassung.bestaetigt} bestätigt, {p.zusammenfassung.verworfen} verworfen.
      </p>

      {p.befunde.length > 0 && (
        <table className={styles.tabelle}>
          <thead>
            <tr>
              <th scope="col">Befund</th>
              <th scope="col">Risiko</th>
              <th scope="col">Rückruf (Suche)</th>
              <th scope="col">Entscheidung</th>
            </tr>
          </thead>
          <tbody>
            {p.befunde.map((b) => (
              <tr key={b.id}>
                <th scope="row">{b.vorgabe}</th>
                <td>
                  <span className={styles.risiko} data-risiko={b.risiko}>
                    {b.risiko}
                  </span>
                </td>
                <td className={styles.leise}>
                  {b.rueckrufStatus === 'treffer' && b.rueckruf ? b.rueckruf.kampagne : b.rueckrufStatus === 'fehler' ? 'Abfrage fehlgeschlagen' : 'kein Treffer'}
                </td>
                <td>
                  <span className={styles.entscheidung} data-entscheidung={b.entscheidung}>
                    {ENTSCHEIDUNG_TEXT[b.entscheidung]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 className={styles.unterTitel}>Abgleich mit den im Cockpit Lab eingebauten Fehlern</h3>
      <ul className={styles.abgleich}>
        <li>
          Eingebaut (am Bild prüfbar): <strong>{liste(a.eingebaut)}</strong>
        </li>
        <li>
          Gefunden: <strong>{liste(a.gefunden)}</strong> ({a.gefunden.length} von {a.eingebaut.length})
        </li>
        <li>
          Übersehen: <strong>{liste(a.verpasst)}</strong>
        </li>
        <li>
          Zusätzlich gemeldet: <strong>{liste(a.zusaetzlich)}</strong>
        </li>
        {a.nichtPruefbar.length > 0 && (
          <li>
            Eingebaut, aber nicht am Bild prüfbar (nicht mitgezählt): <strong>{liste(a.nichtPruefbar)}</strong>
          </li>
        )}
      </ul>

      {p.referenzfall?.rueckruf && (
        <p className={styles.leise}>
          Referenzfall {REFERENZFALL.kampagne} ({REFERENZFALL.beleg}), abgerufen über die Kampagnennummer und nicht Teil der Suchergebnisse:{' '}
          {p.referenzfall.rueckruf.hersteller}, {p.referenzfall.rueckruf.komponente}.
        </p>
      )}

      <div className={styles.protokollFuss}>
        <button type="button" className={styles.knopfLeise} onClick={() => herunterladen(p)}>
          Protokoll als JSON speichern
        </button>
        <span className={styles.leise}>{datei ? `Von n8n gespeichert: ${datei}` : 'n8n hat die Datei nicht gespeichert.'}</span>
      </div>
    </section>
  );
}
