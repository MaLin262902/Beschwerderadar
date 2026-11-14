import { useEffect, useRef, useState } from 'react';
import type { Ausgeschlossen, Buendel, Entscheidungswert, Rueckruf } from '../gemeinsam/typen';
import styles from './Dashboard.module.css';
import zusatz from './Zusatz.module.css';

const datum = (iso: string) => new Date(iso).toLocaleDateString('de-DE');
const kurz = (t: string, n: number) => (t.length > n ? t.slice(0, n).trimEnd() + ' …' : t);

export interface BuendelEntscheidung {
  entscheidung?: Entscheidungswert;
  kategorie?: string;
}

interface Props {
  buendel: Buendel;
  nummer: number;
  stand: BuendelEntscheidung;
  gesperrt: boolean;
  /** Problemfelder, aus denen gewählt werden kann (eigene und von der KI vorgeschlagene) */
  felder: string[];
  /** Offizielle Rückrufe des Fahrzeugs, um Vorschläge der KI mit Text und Link zu zeigen */
  rueckrufe: Rueckruf[];
  /** Beschwerden, die der Mensch hier von Hand zugeordnet hat (noch nicht abgeschickt) */
  zugeordnet: Ausgeschlossen[];
  /** Zweiter Klick auf dieselbe Entscheidung nimmt sie zurück (wert ist dann undefined). */
  onEntscheiden: (wert: Entscheidungswert | undefined) => void;
  onKategorie: (kategorie: string) => void;
}

function RueckrufHinweis({ buendel, rueckrufe }: { buendel: Buendel; rueckrufe: Rueckruf[] }) {
  const vorschlaege = buendel.rueckrufe ?? [];
  if (vorschlaege.length === 0) return null;
  return (
    <div className={zusatz.rueckrufLeiste}>
      {vorschlaege.map((v) => {
        const r = rueckrufe.find((x) => x.kampagne === v.kampagne);
        return (
          <span key={v.kampagne} className={zusatz.tipp}>
            <a className={zusatz.rueckrufSymbol} href={r?.url ?? `https://www.nhtsa.gov/recalls?nhtsaId=${v.kampagne.slice(0, 6)}`} target="_blank" rel="noopener noreferrer" aria-label={`Möglicher Rückruf ${v.kampagne}, öffnet das offizielle Rückrufportal der NHTSA`}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12a9 9 0 1 0 3-6.7" />
                <path d="M3 4v5h5" />
                <path d="M12 8v5" />
                <path d="M12 16.5v.01" />
              </svg>
              Möglicher Rückruf {v.kampagne.slice(0, 6)}
            </a>
            <span className={zusatz.tippText} role="tooltip">
              <strong>Vorschlag der KI, nicht geprüft</strong>
              <span>
                {r ? `${r.komponente}: ${kurz(r.zusammenfassung, 240)}` : `Kampagne ${v.kampagne}`}
              </span>
              <span>Warum: {v.grund}</span>
              <span className={zusatz.leise}>Klick öffnet das offizielle Rückrufportal der NHTSA.</span>
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function BuendelKarte({ buendel: b, nummer, stand, gesperrt, felder, rueckrufe, zugeordnet, onEntscheiden, onKategorie }: Props) {
  const kategorie = stand.kategorie ?? b.kategorie;
  const geaendert = kategorie !== b.kategorie;
  const kennung = `b-${b.id}`;
  const [originaleOffen, setOriginaleOffen] = useState(false);
  // Markierte Beschwerden in der Liste der Originaltexte: die Quellen eines Satzes oder die Beschwerden mit Unfall
  const [markiert, setMarkiert] = useState<Set<number>>(new Set());
  const markierteZeile = useRef<HTMLLIElement | null>(null);
  const erste = b.beschwerden.find((x) => markiert.has(x.odiNumber))?.odiNumber ?? null;

  useEffect(() => {
    if (erste !== null) markierteZeile.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [markiert, originaleOffen, erste]);

  const zeige = (odis: number[]) => {
    setOriginaleOffen(true);
    setMarkiert(new Set(odis));
  };
  const nutzeZusammenfassung = b.zusammenfassung && b.zusammenfassung.length > 0;

  return (
    <article className={styles.buendel} data-entscheidung={stand.entscheidung} data-unfall={b.mitUnfall > 0 ? 'ja' : 'nein'} aria-labelledby={kennung}>
      <header className={styles.buendelKopf}>
        <span className={styles.nummer} aria-hidden="true">{nummer}</span>
        <h3 id={kennung} className={styles.buendelTitel}>{b.label}</h3>
        <span className={styles.anzahl}>{b.anzahl} {b.anzahl === 1 ? 'Beschwerde' : 'Beschwerden'}</span>
        {b.mitUnfall > 0 && (
          <button
            type="button"
            className={styles.unfall}
            title="Laut NHTSA-Feldern Unfall, Verletzte oder Tote (von der KI nicht geschätzt). Klick zeigt diese Beschwerden."
            onClick={() => zeige(b.beschwerden.filter((x) => x.unfall || x.verletzte > 0 || x.tote > 0).map((x) => x.odiNumber))}
          >
            {b.mitUnfall} mit Unfall oder Verletzten
          </button>
        )}
      </header>

      <label className={styles.kategorieFeld}>
        <span>
          Problemfeld{geaendert ? ' (geändert)' : ''}
          {b.vonKi && !geaendert && <span className={zusatz.markeKi}>neu von der KI vorgeschlagen</span>}
        </span>
        <select value={kategorie} disabled={gesperrt} onChange={(e) => onKategorie(e.target.value)} data-geaendert={geaendert}>
          {felder.map((k) => (
            <option key={k} value={k}>
              {k}
              {k === b.kategorie ? ' (Vorschlag der KI)' : ''}
            </option>
          ))}
        </select>
        {b.vonKi && !geaendert && <span className={zusatz.leise}>Mit „Bestätigen“ übernehmen Sie das neue Problemfeld.</span>}
      </label>

      <h4 className={styles.unterTitel}>Zusammenfassung (Deutsch, von der KI)</h4>
      {nutzeZusammenfassung ? (
        <p className={zusatz.zusammenfassung}>
          {b.zusammenfassung!.map((s, i) => (
            <span key={i}>
              {s.text}
              <span className={zusatz.tipp}>
                <button type="button" className={zusatz.quellenIcon} onClick={() => zeige(s.quellen)} aria-label={`Quellen dieses Satzes: ${s.quellen.map((q) => `NHTSA ${q}`).join(', ')}. Markiert sie in den Originaltexten.`}>
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
                    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
                  </svg>
                </button>
                <span className={zusatz.tippText} role="tooltip">
                  <strong>Quellen dieses Satzes</strong>
                  <span>{s.quellen.map((q) => `NHTSA ${q}`).join(', ')}</span>
                  <span className={zusatz.leise}>Klick markiert diese Beschwerden in den Originaltexten.</span>
                </span>
              </span>{' '}
            </span>
          ))}
        </p>
      ) : (
        <>
          <p className={zusatz.leise}>
            Für dieses Bündel liegt keine Zusammenfassung vor{b.manuell ? ' (von Hand angelegt)' : ' (die KI-Antwort fehlte oder war nicht prüfbar)'}. Die Kurzfassungen der Beschwerden:
          </p>
          <ul className={styles.kurz}>
            {b.beschwerden.slice(0, 3).map((x) => (
              <li key={x.odiNumber}>{x.kurzfassung}</li>
            ))}
            {b.beschwerden.length > 3 && <li className={styles.leise}>und {b.beschwerden.length - 3} weitere, siehe Originaltexte</li>}
          </ul>
        </>
      )}

      <RueckrufHinweis buendel={b} rueckrufe={rueckrufe} />

      {zugeordnet.length > 0 && (
        <div className={zusatz.zugeordnet}>
          <strong>Von Hand zugeordnet ({zugeordnet.length}, zählen im Bericht mit)</strong>
          <ul>
            {zugeordnet.map((a) => (
              <li key={a.odiNumber}>
                NHTSA {a.odiNumber}: {a.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className={styles.originale} open={originaleOffen} onToggle={(e) => setOriginaleOffen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          Originaltexte der NHTSA ({b.beschwerden.length})
          {markiert.size > 0 && originaleOffen && (
            <button
              type="button"
              className={zusatz.markierungWeg}
              onClick={(e) => {
                e.preventDefault();
                setMarkiert(new Set());
              }}
            >
              {markiert.size} markiert, Markierung aufheben
            </button>
          )}
        </summary>
        <ul>
          {b.beschwerden.map((x) => (
            <li key={x.odiNumber} ref={erste === x.odiNumber ? markierteZeile : undefined} data-markiert={markiert.has(x.odiNumber) ? 'ja' : undefined}>
              <p className={styles.originalKopf}>
                <strong>NHTSA {x.odiNumber}</strong> · eingegangen {datum(x.eingegangen)}
                {(x.unfall || x.verletzte > 0 || x.tote > 0) && (
                  <span className={styles.unfallKlein}>
                    {[x.unfall ? 'Unfall' : '', x.verletzte > 0 ? `${x.verletzte} Verletzte` : '', x.tote > 0 ? `${x.tote} Tote` : ''].filter(Boolean).join(', ')}
                  </span>
                )}
                {b.manuellHinzu?.includes(x.odiNumber) && <span className={zusatz.markeKi}>vom Menschen zugeordnet</span>}
              </p>
              <p className={styles.originalText} lang="en">{x.original}</p>
              <p className={styles.leise}>KI-Begründung: {x.begruendung}</p>
            </li>
          ))}
        </ul>
      </details>

      <footer className={zusatz.entscheidung}>
        <button type="button" className={zusatz.knopfBestaetigen} aria-pressed={stand.entscheidung === 'bestaetigt'} disabled={gesperrt} onClick={() => onEntscheiden(stand.entscheidung === 'bestaetigt' ? undefined : 'bestaetigt')}>
          {stand.entscheidung === 'bestaetigt' ? '✓ Bestätigt' : 'Bestätigen'}
        </button>
        <button type="button" className={zusatz.knopfVerwerfen} aria-pressed={stand.entscheidung === 'verworfen'} disabled={gesperrt} onClick={() => onEntscheiden(stand.entscheidung === 'verworfen' ? undefined : 'verworfen')}>
          {stand.entscheidung === 'verworfen' ? '✕ Verworfen' : 'Verwerfen'}
        </button>
      </footer>
    </article>
  );
}
