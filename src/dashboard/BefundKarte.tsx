import type { KatalogEintrag } from '../gemeinsam/katalog';
import { REFERENZFALL } from '../gemeinsam/referenzfall';
import type { Befund, Entscheidungswert, Referenzfall, Rueckruf } from '../gemeinsam/typen';
import { HINWEIS_NUR_BESCHREIBUNG } from './Pruefumfang';
import styles from './Dashboard.module.css';

const RISIKO_TEXT = { kritisch: 'Kritisch', hoch: 'Hoch', mittel: 'Mittel', niedrig: 'Niedrig' } as const;

function RueckrufBlock({ r, art }: { r: Rueckruf; art: 'suche' | 'referenz' }) {
  const einheiten = r.betroffeneFahrzeuge !== null ? `${r.betroffeneFahrzeuge.toLocaleString('de-DE')} Fahrzeuge` : null;
  return (
    <div className={styles.rueckruf} data-art={art}>
      <p className={styles.rueckrufKopf}>
        <span className={styles.rueckrufMarke}>{art === 'suche' ? 'Suchtreffer (NHTSA)' : 'Referenzfall'}</span>
        <a href={r.url} target="_blank" rel="noreferrer noopener">
          Rückruf {r.kampagne}
        </a>
      </p>
      {art === 'referenz' && (
        <p className={styles.rueckrufHinweis}>
          Fest hinterlegter Fall aus {REFERENZFALL.beleg}. Er wurde über die Kampagnennummer abgerufen und nicht von der
          Suche gefunden.
        </p>
      )}
      <p className={styles.rueckrufTitel}>
        {r.hersteller}, {r.fahrzeug}
      </p>
      <p>{r.zusammenfassung}</p>
      <p className={styles.leise}>
        Komponente: {r.komponente}
        {einheiten ? ` · ${einheiten}` : ''} · gemeldet {r.datum}
      </p>
      {r.folge && <p className={styles.leise}>Folge laut NHTSA: {r.folge}</p>}
    </div>
  );
}

interface Props {
  befund: Befund;
  eintrag: KatalogEintrag | undefined;
  referenzfall: Referenzfall | null;
  entscheidung: Entscheidungswert | undefined;
  gesperrt: boolean;
  markiert: boolean;
  onEntscheiden: (wert: Entscheidungswert) => void;
  onMarkieren: () => void;
}

export function BefundKarte({ befund: b, eintrag, referenzfall, entscheidung, gesperrt, markiert, onEntscheiden, onMarkieren }: Props) {
  const nichtVisuell = eintrag?.pruefbarkeit === 'nicht-visuell';
  const zeigeReferenz = (REFERENZFALL.fuerVorgaben as readonly string[]).includes(b.vorgabeId) && referenzfall?.rueckruf;
  return (
    <article className={styles.befund} data-risiko={b.risiko} data-entscheidung={entscheidung} aria-labelledby={`b-${b.id}`}>
      <header className={styles.befundKopf}>
        <span className={styles.risiko} data-risiko={b.risiko}>
          {RISIKO_TEXT[b.risiko]}
        </span>
        <h3 id={`b-${b.id}`} className={styles.befundTitel}>
          {b.vorgabe}
        </h3>
        {nichtVisuell && <span className={styles.marke}>{HINWEIS_NUR_BESCHREIBUNG}</span>}
      </header>

      <p>{b.begruendung}</p>
      <p className={styles.leise}>{nichtVisuell ? 'Aus der Beschreibung' : 'Im Bild'}: {b.beleg}</p>

      <div className={styles.szenario}>
        <h4>Unfallszenario (Inversion)</h4>
        <p className={styles.szenarioTitel}>{b.szenario.titel}</p>
        <p>{b.szenario.ablauf}</p>
        <p className={styles.leise}>Folge: {b.szenario.folge}</p>
      </div>

      <p className={styles.leise}>
        Risiko „{RISIKO_TEXT[b.risiko].toLowerCase()}“: {b.risikoBegruendung} (Skala je 1 bis 5)
      </p>

      {b.rueckrufStatus === 'treffer' && b.rueckruf && <RueckrufBlock r={b.rueckruf} art="suche" />}
      {b.rueckrufStatus === 'keiner' && (
        <p className={styles.keinRueckruf}>Die Suche in der NHTSA-Datenbank hat keinen passenden Rückruf gefunden.</p>
      )}
      {b.rueckrufStatus === 'fehler' && (
        <p className={styles.keinRueckruf} data-fehler="true">
          Die NHTSA-Abfrage ist fehlgeschlagen. Zu diesem Befund liegt kein Suchergebnis vor.
        </p>
      )}
      {zeigeReferenz && referenzfall?.rueckruf && (
        // Hat die Suche denselben Rückruf gefunden, steht er nur einmal da (als Suchtreffer) mit Hinweis auf den Referenzfall.
        b.rueckruf?.kampagne === referenzfall.rueckruf.kampagne ? (
          <p className={styles.rueckrufHinweis}>
            Dieser Rückruf ist zugleich der Referenzfall aus {REFERENZFALL.beleg}. Hier hat ihn auch die Suche gefunden.
          </p>
        ) : (
          <RueckrufBlock r={referenzfall.rueckruf} art="referenz" />
        )
      )}

      <footer className={styles.befundFuss}>
        {b.bereich && (
          <button type="button" className={styles.knopfLeise} aria-pressed={markiert} onClick={onMarkieren}>
            Im Screenshot zeigen
          </button>
        )}
        <span className={styles.abstand} />
        <button
          type="button"
          className={styles.knopfBestaetigen}
          aria-pressed={entscheidung === 'bestaetigt'}
          disabled={gesperrt}
          onClick={() => onEntscheiden('bestaetigt')}
        >
          Bestätigen
        </button>
        <button
          type="button"
          className={styles.knopfVerwerfen}
          aria-pressed={entscheidung === 'verworfen'}
          disabled={gesperrt}
          onClick={() => onEntscheiden('verworfen')}
        >
          Verwerfen
        </button>
      </footer>
    </article>
  );
}
