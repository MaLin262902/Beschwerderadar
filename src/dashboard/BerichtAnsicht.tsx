import { useRef, useState } from 'react';
import type { Lauf, Protokoll } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';

function herunterladen(inhalt: string, name: string, typ: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([inhalt], { type: typ }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const ENTSCHEIDUNG = { bestaetigt: 'bestätigt', verworfen: 'verworfen' } as const;

function ProtokollTabelle({ p }: { p: Protokoll }) {
  const z = p.zusammenfassung;
  return (
    <>
      <p>
        {z.beschwerden} Beschwerden eingeordnet, {z.imBereich} im Bereich Cockpit und HMI, {z.ausserhalb} außerhalb. {z.buendel} Probleme: {z.bestaetigt} bestätigt (inklusive von Hand angelegter), {z.verworfen} verworfen,
        bei {z.kategorieGeaendert} das Problemfeld der KI geändert, {z.zugeordnet} Beschwerden von Hand zugeordnet.
      </p>
      {p.buendel.length > 0 && (
        <table className={styles.tabelle}>
          <thead>
            <tr>
              <th scope="col">Problem</th>
              <th scope="col">Beschwerden</th>
              <th scope="col">Problemfeld</th>
              <th scope="col">Entscheidung</th>
            </tr>
          </thead>
          <tbody>
            {p.buendel.map((b) => (
              <tr key={b.id}>
                <th scope="row">{b.label}</th>
                <td>{b.anzahl}{b.mitUnfall > 0 ? `, ${b.mitUnfall} mit Unfall` : ''}</td>
                <td>
                  {b.kategorie}
                  {b.kategorieGeaendert && <span className={styles.korrektur}>geändert, KI: {b.urspruenglicheKategorie}</span>}
                </td>
                <td>
                  <span className={styles.entscheidung} data-entscheidung={b.entscheidung}>
                    {ENTSCHEIDUNG[b.entscheidung]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** Bericht (formatiertes Dokument, nur bestätigte Probleme) und Prüfprotokoll (alle Probleme, Korrekturen). */
export function BerichtAnsicht({ lauf, protokoll: p }: { lauf: Lauf; protokoll: Protokoll }) {
  const [reiter, setReiter] = useState<'bericht' | 'protokoll'>('bericht');
  const rahmen = useRef<HTMLIFrameElement>(null);
  return (
    <section className={styles.block} aria-labelledby="bericht-titel">
      <h2 id="bericht-titel" className={styles.blockTitel}>Bericht und Protokoll</h2>
      <div className={styles.reiter} role="tablist" aria-label="Ansicht">
        {(['bericht', 'protokoll'] as const).map((r) => (
          <button key={r} type="button" role="tab" aria-selected={reiter === r} onClick={() => setReiter(r)}>
            {r === 'bericht' ? 'Bericht' : 'Prüfprotokoll'}
          </button>
        ))}
      </div>
      {reiter === 'bericht' ? (
        // Der Bericht ist ein eigenes HTML-Dokument. Ohne Skripte eingebettet; „allow-modals“ nur für den Druckdialog.
        <iframe ref={rahmen} className={styles.berichtRahmen} title="Bericht" srcDoc={p.bericht} sandbox="allow-same-origin allow-modals" />
      ) : (
        <ProtokollTabelle p={p} />
      )}
      <div className={styles.protokollFuss}>
        {reiter === 'bericht' && (
          <button type="button" className={styles.knopfLeise} onClick={() => rahmen.current?.contentWindow?.print()}>
            Drucken oder als PDF speichern
          </button>
        )}
        <button type="button" className={styles.knopfLeise} onClick={() => herunterladen(p.bericht, `bericht-${p.runId}.html`, 'text/html')}>
          Bericht speichern (HTML)
        </button>
        <button type="button" className={styles.knopfLeise} onClick={() => herunterladen(JSON.stringify(p, null, 2), `protokoll-${p.runId}.json`, 'application/json')}>
          Protokoll speichern (JSON)
        </button>
      </div>
      <p className={styles.leise}>
        {lauf.protokollDatei ? `Von n8n gespeichert: ${lauf.protokollDatei}` : 'n8n hat das Protokoll nicht gespeichert.'}
        {lauf.berichtDatei ? ` und ${lauf.berichtDatei}` : ''}
      </p>
    </section>
  );
}
