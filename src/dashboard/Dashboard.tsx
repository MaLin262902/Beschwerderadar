import { useMemo, useState } from 'react';
import { bildUrl, sendeFreigabe } from '../api/client';
import type { KatalogEintrag } from '../gemeinsam/katalog';
import type { Entscheidungswert, Lauf } from '../gemeinsam/typen';
import { BefundKarte } from './BefundKarte';
import { Fortschritt } from './Fortschritt';
import { ProtokollAnsicht } from './ProtokollAnsicht';
import { Pruefumfang } from './Pruefumfang';
import styles from './Dashboard.module.css';
import { useLauf } from './useLauf';
import { vorschauLauf } from './vorschau';

interface Props {
  runId: string | null;
  katalog: KatalogEintrag[];
  vorschau: boolean;
  zumLabor: () => void;
}

export function Dashboard({ runId, katalog, vorschau, zumLabor }: Props) {
  const live = useLauf(vorschau ? null : runId);
  const lauf: Lauf | null = vorschau ? vorschauLauf() : live.lauf;
  const stoerung = vorschau ? null : live.stoerung;

  const [entscheidungen, setEntscheidungen] = useState<Record<string, Entscheidungswert>>({});
  const [markiert, setMarkiert] = useState<string | null>(null);
  const [sendet, setSendet] = useState(false);
  const [sendeFehler, setSendeFehler] = useState<string | null>(null);

  const befunde = lauf?.befunde ?? [];
  const offen = befunde.filter((b) => !entscheidungen[b.id]).length;
  const freigabeMoeglich = !!lauf?.warteAufFreigabe && befunde.length > 0 && offen === 0 && !sendet && !vorschau;
  const gesperrt = !lauf?.warteAufFreigabe || sendet;
  const markierterBefund = befunde.find((b) => b.id === markiert);
  const bereich = markierterBefund?.bereich ?? null;

  const abschliessen = async () => {
    if (!lauf) return;
    setSendet(true);
    setSendeFehler(null);
    try {
      await sendeFreigabe(
        lauf.runId,
        befunde.map((b) => ({ befundId: b.id, entscheidung: entscheidungen[b.id] })),
      );
    } catch (e) {
      setSendeFehler((e as Error).message);
      setSendet(false);
    }
  };

  const eintraege = useMemo(() => new Map(katalog.map((k) => [k.id, k])), [katalog]);

  if (!runId && !vorschau) {
    return (
      <div className={styles.leer}>
        <h2>Noch keine Prüfung gestartet</h2>
        <p>Im Cockpit Lab die Vorgaben einstellen und auf „Entwurf prüfen“ klicken. Hier erscheinen dann Fortschritt, Befunde und Protokoll.</p>
        <button type="button" className={styles.knopfHaupt} onClick={zumLabor}>
          Zum Cockpit Lab
        </button>
      </div>
    );
  }

  return (
    <div className={styles.dashboard}>
      {vorschau && (
        <p className={styles.vorschau} role="note">
          Vorschau mit Beispieldaten. Das ist kein echter Lauf; die Befunde sind erfunden.
        </p>
      )}

      <header className={styles.kopf}>
        <div>
          <h2 className={styles.titel}>Prüfung des Cockpit-Entwurfs</h2>
          <p className={styles.leise}>
            Lauf {lauf?.runId ?? runId} {lauf?.modell ? `· Modell ${lauf.modell}` : ''}
          </p>
        </div>
        <button type="button" className={styles.knopfLeise} onClick={zumLabor}>
          Neuer Entwurf
        </button>
      </header>

      <Fortschritt lauf={lauf} />

      {lauf?.fehler && (
        <div className={styles.fehler} role="alert">
          <strong>Die Prüfung ist fehlgeschlagen.</strong>
          <p>{lauf.fehler.meldung}</p>
          <button type="button" className={styles.knopfLeise} onClick={zumLabor}>
            Zurück zum Cockpit Lab
          </button>
        </div>
      )}
      {stoerung && !lauf?.fehler && (
        <div className={styles.fehler} role="alert">
          <strong>Störung</strong>
          <p>{stoerung}</p>
        </div>
      )}

      <div className={styles.spalten}>
        <div className={styles.links}>
          {lauf && befunde.length === 0 && lauf.schritte.freigabe === 'uebersprungen' && !lauf.fehler && (
            <p className={styles.info}>
              Die KI hat keine verletzte Vorgabe gemeldet. Inversion, Rückrufsuche und Freigabe wurden übersprungen. Das heißt nicht, dass
              der Entwurf fehlerfrei ist (Stichprobe von Hand bleibt nötig).
            </p>
          )}

          {befunde.length > 0 && (
            <section aria-labelledby="befunde-titel">
              <h2 id="befunde-titel" className={styles.blockTitel}>
                Befunde ({befunde.length})
              </h2>
              <div className={styles.befunde}>
                {befunde.map((b) => (
                  <BefundKarte
                    key={b.id}
                    befund={b}
                    eintrag={eintraege.get(b.vorgabeId)}
                    referenzfall={lauf?.referenzfall ?? null}
                    entscheidung={entscheidungen[b.id]}
                    gesperrt={gesperrt}
                    markiert={markiert === b.id}
                    onEntscheiden={(wert) => setEntscheidungen((e) => ({ ...e, [b.id]: wert }))}
                    onMarkieren={() => setMarkiert(markiert === b.id ? null : b.id)}
                  />
                ))}
              </div>

              {lauf?.warteAufFreigabe && !vorschau && (
                <div className={styles.freigabe}>
                  <p>
                    {offen > 0
                      ? `Noch ${offen} von ${befunde.length} Befunden ohne Entscheidung. Ohne Freigabe geht der Workflow nicht weiter.`
                      : 'Alle Befunde sind entschieden.'}
                  </p>
                  <button type="button" className={styles.knopfHaupt} disabled={!freigabeMoeglich} onClick={abschliessen}>
                    {sendet ? 'Wird gesendet …' : 'Freigabe abschließen'}
                  </button>
                  {sendeFehler && <p role="alert" className={styles.sendeFehler}>{sendeFehler}</p>}
                </div>
              )}
            </section>
          )}

          {lauf?.protokoll && <ProtokollAnsicht protokoll={lauf.protokoll} katalog={katalog} datei={lauf.protokollDatei} />}
        </div>

        <aside className={styles.rechts}>
          {lauf?.hatBild && runId && (
            <section className={styles.block} aria-label="Geprüfter Screenshot">
              <h2 className={styles.blockTitel}>Geprüfter Screenshot</h2>
              <div className={styles.bild}>
                <img src={bildUrl(runId)} alt="Screenshot des geprüften Cockpit-Entwurfs" />
                {bereich && (
                  <span
                    className={styles.markierung}
                    style={{
                      top: `${bereich[0] / 10}%`,
                      left: `${bereich[1] / 10}%`,
                      height: `${(bereich[2] - bereich[0]) / 10}%`,
                      width: `${(bereich[3] - bereich[1]) / 10}%`,
                    }}
                  />
                )}
              </div>
              {bereich && <p className={styles.leise}>Markierung: Bereich, den die KI für diesen Befund nennt.</p>}
            </section>
          )}
          <Pruefumfang katalog={katalog} lauf={lauf} />
        </aside>
      </div>
    </div>
  );
}
