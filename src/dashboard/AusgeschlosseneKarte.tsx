import { useState } from 'react';
import type { Ausgeschlossen, Buendel, Entscheidungswert } from '../gemeinsam/typen';
import styles from './Zusatz.module.css';

const datum = (iso: string) => new Date(iso).toLocaleDateString('de-DE');
const NEU = '__neu';

export interface NeuesBuendel {
  key: string;
  label: string;
  kategorie: string;
}

interface Props {
  ausgeschlossen: Ausgeschlossen[];
  buendel: Buendel[];
  entscheidungen: Record<string, Entscheidungswert | undefined>;
  neueBuendel: NeuesBuendel[];
  /** Zuordnung je Beschwerde: Problem-ID oder „neu:Schlüssel“ */
  zuordnung: Record<number, string>;
  felder: string[];
  gesperrt: boolean;
  onZuordnen: (odi: number, ziel: string | null) => void;
  onNeuesBuendel: (odi: number, label: string, kategorie: string) => void;
  offen: boolean;
  onOffen: (offen: boolean) => void;
}

/**
 * Beschwerden, die die KI nicht zum Bereich Cockpit und HMI zählt. Der Nutzer sieht sie und kann sie einem bestehenden
 * Problem oder einem neuen Problem zuordnen. Zugeordnete Beschwerden zählen im Bericht mit.
 */
export function AusgeschlosseneKarte({ ausgeschlossen, buendel, entscheidungen, neueBuendel, zuordnung, felder, gesperrt, onZuordnen, onNeuesBuendel, offen, onOffen }: Props) {
  const [neuFuer, setNeuFuer] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [kategorie, setKategorie] = useState(felder[0] ?? '');
  const zugeordnet = Object.keys(zuordnung).length;
  const kategorieWert = felder.includes(kategorie) ? kategorie : (felder[0] ?? '');

  return (
    <section id="ausserhalb" className={styles.karte} aria-labelledby="ausserhalb-titel">
      <details className={styles.klappe} open={offen} onToggle={(e) => onOffen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <h2 id="ausserhalb-titel">Außerhalb unseres Bereichs ({ausgeschlossen.length})</h2>
      </summary>
      <div className={styles.klappeInhalt}>
      <p className={styles.leise}>
        Diese Beschwerden hat die KI nicht zu Cockpit und HMI gezählt (zum Beispiel Türen oder Reifen). Prüfen Sie die Einschätzung. Was doch dazugehört, ordnen Sie einem Problem zu oder legen ein neues an.
        Zugeordnete Beschwerden zählen im Bericht mit.{zugeordnet > 0 ? ` Bisher zugeordnet: ${zugeordnet}.` : ''}
      </p>
      <ul className={styles.ausListe}>
        {ausgeschlossen.map((a) => {
          const ziel = zuordnung[a.odiNumber] ?? '';
          const verworfenesZiel = !ziel.startsWith('neu:') && ziel !== '' && entscheidungen[ziel] === 'verworfen';
          return (
            <li key={a.odiNumber} id={`aus-${a.odiNumber}`} data-zugeordnet={ziel ? 'ja' : undefined}>
              <p>
                <strong>NHTSA {a.odiNumber}</strong> · {datum(a.eingegangen)} · {a.label}
              </p>
              <p className={styles.leise}>{a.kurzfassung} (KI: {a.begruendung})</p>
              <details>
                <summary>Originaltext</summary>
                <p lang="en" className={styles.originalText}>{a.original}</p>
              </details>
              <label className={styles.feld}>
                <span>Zuordnen zu</span>
                <select
                  value={ziel}
                  disabled={gesperrt}
                  onChange={(e) => {
                    if (e.target.value === NEU) {
                      setNeuFuer(a.odiNumber);
                      setLabel('');
                    } else {
                      setNeuFuer(null);
                      onZuordnen(a.odiNumber, e.target.value || null);
                    }
                  }}
                >
                  <option value="">Nicht zuordnen (bleibt außerhalb)</option>
                  <optgroup label="Bestehende Probleme">
                    {buendel.map((b) => (
                      <option key={b.id} value={b.id} disabled={entscheidungen[b.id] === 'verworfen'}>
                        {b.label}
                        {entscheidungen[b.id] === 'verworfen' ? ' (verworfen)' : ''}
                      </option>
                    ))}
                  </optgroup>
                  {neueBuendel.length > 0 && (
                    <optgroup label="Von Hand angelegt">
                      {neueBuendel.map((n) => (
                        <option key={n.key} value={`neu:${n.key}`}>
                          {n.label} (neu)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value={NEU}>Neues Problem anlegen …</option>
                </select>
              </label>
              {verworfenesZiel && <p className={styles.fehlerText}>Das Problem ist verworfen. Zuordnung ändern oder die Entscheidung zurücknehmen.</p>}
              {neuFuer === a.odiNumber && (
                <div className={styles.neuForm}>
                  <label className={styles.feld}>
                    <span>Name des neuen Problems</span>
                    <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="z. B. Rückspiegel-Steuerung" />
                  </label>
                  <label className={styles.feld}>
                    <span>Problemfeld</span>
                    <select value={kategorieWert} onChange={(e) => setKategorie(e.target.value)}>
                      {felder.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className={styles.zeile}>
                    <button
                      type="button"
                      className={styles.knopfHaupt}
                      disabled={label.trim().length < 3}
                      onClick={() => {
                        onNeuesBuendel(a.odiNumber, label.trim(), kategorieWert);
                        setNeuFuer(null);
                      }}
                    >
                      Anlegen und zuordnen
                    </button>
                    <button type="button" className={styles.knopfLeise} onClick={() => setNeuFuer(null)}>
                      Abbrechen
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      </div>
      </details>
    </section>
  );
}
