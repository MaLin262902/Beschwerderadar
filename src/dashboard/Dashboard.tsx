import { useMemo, useState } from 'react';
import { sendeFreigabe, starteLauf } from '../api/client';
import { erlaubteKategorien, labelSchluessel } from '../gemeinsam/radar';
import type { Einstellungen, Entscheidungswert, Fahrzeug, Zuordnung } from '../gemeinsam/typen';
import { AbrufLeiste } from './AbrufLeiste';
import { AusgeschlosseneKarte, type NeuesBuendel } from './AusgeschlosseneKarte';
import { BerichtAnsicht } from './BerichtAnsicht';
import { BuendelKarte, type BuendelEntscheidung } from './BuendelKarte';
import { Fortschritt } from './Fortschritt';
import { RueckrufKarte } from './RueckrufKarte';
import { Systemfenster } from './Systemfenster';
import styles from './Dashboard.module.css';
import zusatz from './Zusatz.module.css';
import { useEinstellungen } from './useEinstellungen';
import { useLauf } from './useLauf';

const datumZeit = (iso: string) => new Date(iso).toLocaleString('de-DE');

export function Dashboard() {
  // Die Lauf-ID steht in der Adresse (?lauf=…), damit ein Neuladen der Seite den laufenden Lauf nicht verliert.
  const [runId, setRunId] = useState<string | null>(() => new URLSearchParams(window.location.search).get('lauf'));
  const { lauf, stoerung } = useLauf(runId);
  const { auswahl, aendere } = useEinstellungen();

  const [startet, setStartet] = useState(false);
  const [startFehler, setStartFehler] = useState<string | null>(null);
  const [stand, setStand] = useState<Record<string, BuendelEntscheidung>>({});
  const [zuordnung, setZuordnung] = useState<Record<number, string>>({});
  const [neueBuendel, setNeueBuendel] = useState<NeuesBuendel[]>([]);
  const [sendet, setSendet] = useState(false);
  const [sendeFehler, setSendeFehler] = useState<string | null>(null);

  const buendel = lauf?.buendel ?? [];
  const ausgeschlossen = lauf?.ausgeschlossen ?? [];
  // Nach der Freigabe stehen hier nur noch die Beschwerden, die außerhalb geblieben sind.
  const ausListe = lauf?.protokoll ? lauf.protokoll.ausgeschlossen : ausgeschlossen;
  const felder = useMemo(() => erlaubteKategorien(buendel, lauf?.einstellungen.problemfelder ?? []), [buendel, lauf?.einstellungen.problemfelder]);
  const offen = buendel.filter((b) => !stand[b.id]?.entscheidung).length;
  const gesperrt = !lauf?.warteAufFreigabe || sendet;
  const laeuft = !!lauf && !lauf.fehler && lauf.schritte.bericht !== 'fertig';
  const entscheidungen = Object.fromEntries(buendel.map((b) => [b.id, stand[b.id]?.entscheidung])) as Record<string, Entscheidungswert | undefined>;

  // Zuordnungen in die Form für den Server bringen; solche, deren neues Bündel es nicht mehr gibt, fallen weg.
  const zuordnungen: Zuordnung[] = Object.entries(zuordnung).flatMap(([odi, ziel]): Zuordnung[] => {
    if (!ziel.startsWith('neu:')) return [{ odiNumber: Number(odi), ziel: { buendelId: ziel } }];
    const n = neueBuendel.find((x) => `neu:${x.key}` === ziel);
    return n ? [{ odiNumber: Number(odi), ziel: { neu: { label: n.label, kategorie: n.kategorie } } }] : [];
  });
  const konflikte = zuordnungen.filter((z) => 'buendelId' in z.ziel && entscheidungen[z.ziel.buendelId] === 'verworfen').length;
  const bereit = offen === 0 && konflikte === 0;

  const abrufen = async (fahrzeug: Fahrzeug, einstellungen: Einstellungen) => {
    setStartet(true);
    setStartFehler(null);
    try {
      const id = `lauf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await starteLauf({ runId: id, fahrzeug, einstellungen });
      window.history.replaceState(null, '', `?lauf=${encodeURIComponent(id)}`);
      setStand({});
      setZuordnung({});
      setNeueBuendel([]);
      setSendeFehler(null);
      setSendet(false);
      setRunId(id);
    } catch (e) {
      setStartFehler((e as Error).message);
    } finally {
      setStartet(false);
    }
  };

  const legeNeuesBuendelAn = (odi: number, label: string, kategorie: string) => {
    const vorhanden = neueBuendel.find((n) => n.kategorie === kategorie && labelSchluessel(n.label) === labelSchluessel(label));
    const key = vorhanden?.key ?? `n${neueBuendel.length + 1}`;
    if (!vorhanden) setNeueBuendel([...neueBuendel, { key, label, kategorie }]);
    setZuordnung((z) => ({ ...z, [odi]: `neu:${key}` }));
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
        zuordnungen,
      );
    } catch (e) {
      setSendeFehler((e as Error).message);
      setSendet(false);
    }
  };

  // Nach dem Neuladen der Seite stehen die Entscheidungen nur noch im Protokoll.
  const endgueltig = (id: string): BuendelEntscheidung => {
    const e = lauf?.protokoll?.buendel.find((x) => x.id === id);
    return e ? { entscheidung: e.entscheidung, kategorie: e.kategorie } : {};
  };

  const f = lauf?.fahrzeug;
  return (
    <div className={styles.dashboard}>
      <AbrufLeiste auswahl={auswahl} onAuswahl={aendere} startet={startet} aktiv={laeuft && !lauf?.warteAufFreigabe} fehler={startFehler} onAbrufen={abrufen} />

      {!runId && (
        <div className={styles.leer}>
          <h2>Noch kein Abruf gestartet</h2>
          <p>Fahrzeug wählen, bei Bedarf unter „Einstellungen“ Menge und Problemfelder anpassen und „Neue Beschwerden abrufen“ klicken. Hier erscheinen dann Fortschritt, Bündel, Freigabe, Bericht und Protokoll.</p>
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
                {lauf?.einstellungen.von || lauf?.einstellungen.bis ? ` (Zeitraum ${lauf.einstellungen.von ? new Date(lauf.einstellungen.von).toLocaleDateString('de-DE') : 'Anfang'} bis ${lauf.einstellungen.bis ? new Date(lauf.einstellungen.bis).toLocaleDateString('de-DE') : 'heute'})` : ''}
                {lauf?.anzahlBedienprobleme != null && lauf.anzahlBeschwerden != null
                  ? `, davon ${lauf.anzahlBedienprobleme} im Bereich Cockpit und HMI und ${lauf.anzahlBeschwerden - lauf.anzahlBedienprobleme} außerhalb`
                  : ''}
              </p>
            </div>
          </header>

          <Fortschritt lauf={lauf} />
          <Systemfenster verlauf={lauf?.verlauf ?? []} laeuft={laeuft} />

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
              <button type="button" className={styles.knopfHaupt} disabled={startet} onClick={() => void abrufen(lauf.fahrzeug, lauf.einstellungen)}>
                {startet ? 'Wird gestartet …' : 'Erneut versuchen'}
              </button>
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
              Die KI hat unter den {lauf.anzahlBeschwerden} Beschwerden keine im Bereich Cockpit und HMI gefunden. Es gibt nichts freizugeben. Das heißt nicht, dass es keine gibt: Stichproben von Hand bleiben nötig. Unten unter „Außerhalb unseres Bereichs“ lässt sich die Einschätzung prüfen.
            </p>
          )}

          {buendel.length > 0 && (
            <section aria-labelledby="buendel-titel">
              <h2 id="buendel-titel" className={styles.blockTitel}>
                Bündel ({buendel.length}), nach Anzahl sortiert
              </h2>
              {lauf?.schritte.aufbereitung === 'laeuft' && <p className={styles.leise}>Gemini schreibt noch die Zusammenfassungen. Sobald sie da sind, lässt sich entscheiden.</p>}
              <div className={styles.buendelListe}>
                {buendel.map((b, i) => (
                  <BuendelKarte
                    key={b.id}
                    buendel={b}
                    nummer={i + 1}
                    stand={stand[b.id] ?? endgueltig(b.id)}
                    gesperrt={gesperrt}
                    felder={felder}
                    rueckrufe={lauf?.rueckrufe ?? []}
                    zugeordnet={ausgeschlossen.filter((a) => zuordnung[a.odiNumber] === b.id)}
                    onEntscheiden={(wert) => setStand((s) => ({ ...s, [b.id]: { ...s[b.id], entscheidung: wert } }))}
                    onKategorie={(k) => setStand((s) => ({ ...s, [b.id]: { ...s[b.id], kategorie: k } }))}
                  />
                ))}
              </div>

              {lauf?.warteAufFreigabe && (
                <div className={zusatz.freigabe} data-stufe={bereit ? 'bereit' : 'offen'}>
                  <p>
                    {offen > 0
                      ? `Noch ${offen} von ${buendel.length} Bündeln ohne Entscheidung. Ohne Freigabe geht der Workflow nicht weiter.`
                      : konflikte > 0
                        ? `${konflikte} zugeordnete ${konflikte === 1 ? 'Beschwerde gehört' : 'Beschwerden gehören'} zu einem verworfenen Bündel. Bitte unten ändern.`
                        : 'Alle Bündel sind entschieden. Nur bestätigte Bündel kommen in den Bericht.'}
                    {zuordnungen.length > 0 ? ` ${zuordnungen.length} Beschwerden von Hand zugeordnet.` : ''}
                    {ausgeschlossen.length > zuordnungen.length ? (
                      <>
                        {' '}
                        <a href="#ausserhalb">{ausgeschlossen.length - zuordnungen.length} Beschwerden außerhalb unseres Bereichs ansehen</a>
                      </>
                    ) : null}
                  </p>
                  <button type="button" className={styles.knopfHaupt} disabled={!bereit || sendet} onClick={abschliessen}>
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
          {f && lauf?.rueckrufeStatus && <RueckrufKarte fahrzeug={f} rueckrufe={lauf.rueckrufe} status={lauf.rueckrufeStatus} />}
          {ausListe.length > 0 && (
            <AusgeschlosseneKarte
              ausgeschlossen={ausListe}
              buendel={buendel}
              entscheidungen={entscheidungen}
              neueBuendel={neueBuendel}
              zuordnung={zuordnung}
              felder={felder}
              gesperrt={gesperrt}
              onZuordnen={(odi, ziel) =>
                setZuordnung((z) => {
                  const kopie = { ...z };
                  if (ziel) kopie[odi] = ziel;
                  else delete kopie[odi];
                  return kopie;
                })
              }
              onNeuesBuendel={legeNeuesBuendelAn}
            />
          )}
        </>
      )}
    </div>
  );
}
