import { useState } from 'react';
import { sendeFreigabe, starteLauf } from '../api/client';
import type { Entscheidungswert, Fahrzeug } from '../gemeinsam/typen';
import { AbrufLeiste } from './AbrufLeiste';
import { BerichtAnsicht } from './BerichtAnsicht';
import { BuendelKarte, type BuendelEntscheidung } from './BuendelKarte';
import { Fortschritt } from './Fortschritt';
import styles from './Dashboard.module.css';
import { useLauf } from './useLauf';

const datumZeit = (iso: string) => new Date(iso).toLocaleString('de-DE');

export function Dashboard() {
  // Die Lauf-ID steht in der Adresse (?lauf=…), damit ein Neuladen der Seite den laufenden Lauf nicht verliert.
  const [runId, setRunId] = useState<string | null>(() => new URLSearchParams(window.location.search).get('lauf'));
  const { lauf, stoerung } = useLauf(runId);

  const [startet, setStartet] = useState(false);
  const [startFehler, setStartFehler] = useState<string | null>(null);
  const [stand, setStand] = useState<Record<string, BuendelEntscheidung>>({});
  const [sendet, setSendet] = useState(false);
  const [sendeFehler, setSendeFehler] = useState<string | null>(null);

  const buendel = lauf?.buendel ?? [];
  const offen = buendel.filter((b) => !stand[b.id]?.entscheidung).length;
  const gesperrt = !lauf?.warteAufFreigabe || sendet;
  const laeuft = !!lauf && !lauf.fehler && lauf.schritte.bericht !== 'fertig';

  const abrufen = async (fahrzeug: Fahrzeug) => {
    setStartet(true);
    setStartFehler(null);
    try {
      const id = `lauf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await starteLauf({ runId: id, fahrzeug });
      window.history.replaceState(null, '', `?lauf=${encodeURIComponent(id)}`);
      setStand({});
      setSendeFehler(null);
      setSendet(false);
      setRunId(id);
    } catch (e) {
      setStartFehler((e as Error).message);
    } finally {
      setStartet(false);
    }
  };

  const abschliessen = async () => {
    if (!lauf) return;
    setSendet(true);
    setSendeFehler(null);
    try {
      await sendeFreigabe(
        lauf.runId,
        buendel.map((b) => ({
          buendelId: b.id,
          entscheidung: stand[b.id]!.entscheidung as Entscheidungswert,
          ...(stand[b.id]!.entscheidung === 'bestaetigt' && stand[b.id]!.kategorie && stand[b.id]!.kategorie !== b.kategorie ? { kategorie: stand[b.id]!.kategorie } : {}),
        })),
      );
    } catch (e) {
      setSendeFehler((e as Error).message);
      setSendet(false);
    }
  };

  const f = lauf?.fahrzeug;
  return (
    <div className={styles.dashboard}>
      <AbrufLeiste startet={startet} aktiv={laeuft && !lauf?.warteAufFreigabe} fehler={startFehler} onAbrufen={abrufen} />

      {!runId && (
        <div className={styles.leer}>
          <h2>Noch kein Abruf gestartet</h2>
          <p>Fahrzeug wählen und „Neue Beschwerden abrufen“ klicken. Hier erscheinen dann Fortschritt, Bündel, Freigabe, Bericht und Protokoll.</p>
        </div>
      )}

      {runId && (
        <>
          <header className={styles.kopf}>
            <div>
              <h2 className={styles.titel}>{f ? `${f.make} ${f.model} ${f.modelYear}` : 'Abruf läuft …'}</h2>
              <p className={styles.leise}>
                Lauf {runId}
                {lauf?.modell ? ` · Modell ${lauf.modell}` : ''}
                {lauf?.anzahlBeschwerden != null ? ` · ${lauf.anzahlBeschwerden} Beschwerden` : ''}
                {lauf?.anzahlBedienprobleme != null ? `, davon ${lauf.anzahlBedienprobleme} Bedienprobleme laut KI` : ''}
              </p>
            </div>
          </header>

          <Fortschritt lauf={lauf} />

          {lauf?.quelle?.art === 'cache' && (
            <div className={styles.cacheHinweis} role="status">
              <strong>Zwischengespeicherte Daten vom {datumZeit(lauf.quelle.abgerufenAm)}</strong>
              <p>Die NHTSA war nicht erreichbar. Dieser Lauf nutzt den letzten erfolgreichen Abruf.</p>
            </div>
          )}
          {lauf?.quelle?.art === 'live' && <p className={styles.leise}>Frisch bei der NHTSA abgerufen am {datumZeit(lauf.quelle.abgerufenAm)}.</p>}

          {lauf?.fehler && (
            <div className={styles.fehler} role="alert">
              <strong>Der Lauf ist fehlgeschlagen.</strong>
              <p>{lauf.fehler.meldung}</p>
            </div>
          )}
          {stoerung && !lauf?.fehler && (
            <div className={styles.fehler} role="alert">
              <strong>Störung</strong>
              <p>{stoerung}</p>
            </div>
          )}

          {lauf && lauf.schritte.freigabe === 'uebersprungen' && !lauf.fehler && (
            <p className={styles.info}>
              Die KI hat unter den {lauf.anzahlBeschwerden} Beschwerden kein Bedienproblem gefunden. Es gibt nichts freizugeben. Das heißt nicht, dass es keine gibt: Stichproben von Hand bleiben nötig.
            </p>
          )}

          {buendel.length > 0 && (
            <section aria-labelledby="buendel-titel">
              <h2 id="buendel-titel" className={styles.blockTitel}>
                Bündel ({buendel.length}), nach Anzahl sortiert
              </h2>
              <div className={styles.buendelListe}>
                {buendel.map((b, i) => (
                  <BuendelKarte
                    key={b.id}
                    buendel={b}
                    nummer={i + 1}
                    stand={stand[b.id] ?? {}}
                    gesperrt={gesperrt}
                    onEntscheiden={(wert) => setStand((s) => ({ ...s, [b.id]: { ...s[b.id], entscheidung: wert } }))}
                    onKategorie={(k) => setStand((s) => ({ ...s, [b.id]: { ...s[b.id], kategorie: k } }))}
                  />
                ))}
              </div>

              {lauf?.warteAufFreigabe && (
                <div className={styles.freigabe}>
                  <p>
                    {offen > 0
                      ? `Noch ${offen} von ${buendel.length} Bündeln ohne Entscheidung. Ohne Freigabe geht der Workflow nicht weiter.`
                      : 'Alle Bündel sind entschieden. Nur bestätigte Bündel kommen in den Bericht.'}
                  </p>
                  <button type="button" className={styles.knopfHaupt} disabled={offen > 0 || sendet} onClick={abschliessen}>
                    {sendet ? 'Wird gesendet …' : 'Freigabe abschließen'}
                  </button>
                  {sendeFehler && (
                    <p role="alert" className={styles.sendeFehler}>
                      {sendeFehler}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

          {lauf?.protokoll && <BerichtAnsicht lauf={lauf} protokoll={lauf.protokoll} />}
        </>
      )}
    </div>
  );
}
