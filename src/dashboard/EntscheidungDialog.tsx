import { useEffect, useRef, useState } from 'react';
import { MAX_PROBLEMFELDER, gewaehltesFeld, labelSchluessel } from '../gemeinsam/radar';
import type { Ausgeschlossen, Buendel, Entscheidungswert } from '../gemeinsam/typen';
import styles from './Zusatz.module.css';

const NEU = '__neu';

export interface Bestaetigung {
  kategorie: string;
  /** Beschwerden von außerhalb, die zu diesem Problem gehören sollen */
  zugeordnet: number[];
  /** Das Problemfeld auch in die Einstellungen für künftige Auswertungen übernehmen */
  merken: boolean;
}

export interface FeldWahl {
  name: string;
  /** Woher das Feld stammt, wenn es nicht zu diesem Lauf gehört */
  herkunft?: string;
}

interface Props {
  buendel: Buendel;
  nummer: number;
  art: Entscheidungswert;
  /** Das bisher gewählte Problemfeld */
  kategorie: string;
  felder: FeldWahl[];
  /** Problemfelder aus den Einstellungen, für „auch künftig verwenden“ */
  gemerkt: string[];
  ausgeschlossen: Ausgeschlossen[];
  /** Bisherige Zuordnung je Beschwerde: Problem-ID oder „neu:Schlüssel“ */
  zuordnung: Record<number, string>;
  zielName: (ziel: string) => string;
  onBestaetigen: (b: Bestaetigung) => void;
  onVerwerfen: () => void;
  onSchliessen: () => void;
}

/** Das Fenster, in dem der Nutzer ein Problem prüft und dann bestätigt oder verwirft. */
export function EntscheidungDialog({ buendel: b, nummer, art, kategorie, felder, gemerkt, ausgeschlossen, zuordnung, zielName, onBestaetigen, onVerwerfen, onSchliessen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [wahl, setWahl] = useState(kategorie);
  const [neuName, setNeuName] = useState('');
  const [merken, setMerken] = useState(false);
  const eigene = ausgeschlossen.filter((a) => zuordnung[a.odiNumber] === b.id);
  const [dazu, setDazu] = useState<Set<number>>(() => new Set(eigene.map((a) => a.odiNumber)));

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const feld = wahl === NEU ? gewaehltesFeld(neuName, felder.map((f) => f.name)) : wahl;
  const schonGemerkt = !!feld && gemerkt.some((g) => labelSchluessel(g) === labelSchluessel(feld));
  const platz = gemerkt.length < MAX_PROBLEMFELDER;
  const kopf = `Problem ${nummer}: ${b.label} · ${b.anzahl} ${b.anzahl === 1 ? 'Beschwerde' : 'Beschwerden'}`;

  return (
    <dialog ref={dialog} className={styles.dialog} onClose={onSchliessen} onCancel={onSchliessen} aria-labelledby="entscheidung-titel">
      <form
        method="dialog"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (art === 'verworfen') onVerwerfen();
          else if (feld) onBestaetigen({ kategorie: feld, zugeordnet: [...dazu], merken: merken && !schonGemerkt && platz });
        }}
      >
        <h2 id="entscheidung-titel">{art === 'bestaetigt' ? 'Problem bestätigen' : 'Problem verwerfen?'}</h2>
        <p className={styles.dialogProblem}>{kopf}</p>

        {art === 'verworfen' ? (
          <p>
            Ein verworfenes Problem kommt <strong>nicht in den Bericht</strong>.
            {eigene.length > 0 ? ` ${eigene.length === 1 ? 'Eine zugeordnete Beschwerde wird' : `${eigene.length} zugeordnete Beschwerden werden`} wieder als außerhalb geführt.` : ''} Bis zum Abschließen der Freigabe lässt sich das zurücknehmen.
          </p>
        ) : (
          <>
            <fieldset className={styles.gruppe}>
              <legend>1. In welches Problemfeld gehört es?</legend>
              <div className={styles.wahlListe}>
                {felder.map((f) => (
                  <label key={f.name} data-gewaehlt={wahl === f.name ? 'ja' : undefined}>
                    <input type="radio" name="feld" checked={wahl === f.name} onChange={() => setWahl(f.name)} />
                    <span>{f.name}</span>
                    {f.name === b.kategorie ? <span className={styles.markeKi}>{b.vonKi ? 'neu von der KI vorgeschlagen' : 'Vorschlag der KI'}</span> : f.herkunft ? <span className={styles.leise}>{f.herkunft}</span> : null}
                  </label>
                ))}
                <label data-gewaehlt={wahl === NEU ? 'ja' : undefined}>
                  <input type="radio" name="feld" checked={wahl === NEU} onChange={() => setWahl(NEU)} />
                  <span>Neues Problemfeld anlegen</span>
                </label>
              </div>
              {wahl === NEU && (
                <label className={styles.feld}>
                  <span>Name des neuen Problemfelds (3 bis 60 Zeichen)</span>
                  <input autoFocus value={neuName} maxLength={60} onChange={(e) => setNeuName(e.target.value)} placeholder="z. B. Klima- und Sitzbedienung" />
                </label>
              )}
              {wahl === NEU && neuName.trim().length >= 3 && !feld && <p className={styles.fehlerText}>Dieser Name ist reserviert.</p>}
              {feld && !schonGemerkt && (
                <label className={styles.haken}>
                  <input type="checkbox" checked={merken && platz} disabled={!platz} onChange={(e) => setMerken(e.target.checked)} />
                  <span>{platz ? 'Dieses Problemfeld auch für künftige Auswertungen verwenden' : `Für künftige Auswertungen ist kein Platz mehr (${MAX_PROBLEMFELDER} von ${MAX_PROBLEMFELDER}). Anpassen unter „Einstellungen“.`}</span>
                </label>
              )}
            </fieldset>

            {ausgeschlossen.length > 0 && (
              <details className={styles.dazu} open={eigene.length > 0}>
                <summary>
                  2. Beschwerden von außerhalb dazunehmen (freiwillig){dazu.size > 0 ? `: ${dazu.size} gewählt` : ''}
                </summary>
                <p className={styles.leise}>Die KI hat diese Beschwerden nicht zu Cockpit und HMI gezählt. Angehakte zählen bei diesem Problem mit.</p>
                <div className={styles.wahlListe}>
                  {ausgeschlossen.map((a) => {
                    const woanders = zuordnung[a.odiNumber] && zuordnung[a.odiNumber] !== b.id ? zielName(zuordnung[a.odiNumber]) : '';
                    return (
                      <label key={a.odiNumber} data-gewaehlt={dazu.has(a.odiNumber) ? 'ja' : undefined}>
                        <input
                          type="checkbox"
                          checked={dazu.has(a.odiNumber)}
                          onChange={(e) => {
                            const neu = new Set(dazu);
                            if (e.target.checked) neu.add(a.odiNumber);
                            else neu.delete(a.odiNumber);
                            setDazu(neu);
                          }}
                        />
                        <span>
                          <strong>NHTSA {a.odiNumber}</strong> {a.label}
                        </span>
                        {woanders && <span className={styles.leise}>bisher bei: {woanders}</span>}
                      </label>
                    );
                  })}
                </div>
              </details>
            )}
          </>
        )}

        <div className={styles.dialogFuss}>
          <button type="button" className={styles.knopfLeise} onClick={onSchliessen}>
            Abbrechen
          </button>
          <button type="submit" className={art === 'bestaetigt' ? styles.knopfBestaetigenVoll : styles.knopfVerwerfenVoll} disabled={art === 'bestaetigt' && !feld}>
            {art === 'bestaetigt' ? 'Jetzt bestätigen' : 'Ja, verwerfen'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
