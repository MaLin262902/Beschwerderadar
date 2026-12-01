import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { sendeFreigabe, starteLauf } from '../api/client';
import { erlaubteKategorien, labelSchluessel } from '../gemeinsam/radar';
import type { Einstellungen, Entscheidungswert, Fahrzeug, Zuordnung } from '../gemeinsam/typen';
import { AbrufLeiste } from './AbrufLeiste';
import { AusgeschlosseneKarte, type NeuesBuendel } from './AusgeschlosseneKarte';
import { BerichtAnsicht } from './BerichtAnsicht';
import { BuendelKarte, type BuendelEntscheidung } from './BuendelKarte';
import { EntscheidungDialog, type Bestaetigung, type FeldWahl } from './EntscheidungDialog';
import { Fortschritt } from './Fortschritt';
import { RueckrufKarte } from './RueckrufKarte';
import { Systemfenster } from './Systemfenster';
import styles from './Dashboard.module.css';
import zusatz from './Zusatz.module.css';
import { useEinstellungen } from './useEinstellungen';
import { useLauf } from './useLauf';

const datumZeit = (iso: string) => new Date(iso).toLocaleString('de-DE');

interface Props {
  /** Hier hinterlegt das Dashboard, wie „Neue Auswertung“ im Kopf wirkt. Gibt false zurück, wenn der Nutzer abbricht. */
  neuRef: MutableRefObject<(() => boolean) | null>;
  /** Alle Texte der aktuellen Auswertung, damit das Fachbegriffe-Verzeichnis nur Vorkommendes zeigt (null: keine Auswertung) */
  onTexte: (texte: string | null) => void;
  /** Meldet, ob der Durchlauf abgeschlossen ist (dann erscheint „Neue Auswertung“) */
  onFertig: (fertig: boolean) => void;
}

export function Dashboard({ neuRef, onTexte, onFertig }: Props) {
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
  const [leisteOffen, setLeisteOffen] = useState(true);
  const [listeOffen, setListeOffen] = useState(false);
  const [ausOffen, setAusOffen] = useState(false);
  // Das Problem, zu dem „Freigabe abschließen“ zuletzt gesprungen ist
  const [hervor, setHervor] = useState<string | null>(null);
  // Das offene Fenster zum Bestätigen oder Verwerfen, und die kurze Rückmeldung unten
  const [fenster, setFenster] = useState<{ id: string; art: Entscheidungswert } | null>(null);
  const [meldung, setMeldung] = useState<{ text: string; nr: number } | null>(null);
  const melde = (text: string) => setMeldung((m) => ({ text, nr: (m?.nr ?? 0) + 1 }));
  useEffect(() => {
    if (!meldung) return;
    const id = window.setTimeout(() => setMeldung(null), 6000);
    return () => window.clearTimeout(id);
  }, [meldung]);

  const buendel = lauf?.buendel ?? [];
  const ausgeschlossen = lauf?.ausgeschlossen ?? [];
  // Nach der Freigabe stehen hier nur noch die Beschwerden, die außerhalb geblieben sind.
  const ausListe = lauf?.protokoll ? lauf.protokoll.ausgeschlossen : ausgeschlossen;
  // Wählbare Problemfelder: die des Laufs, bei der Freigabe neu angelegte und die aus den Einstellungen
  const laufFelder = useMemo(() => erlaubteKategorien(buendel, lauf?.einstellungen.problemfelder ?? []), [buendel, lauf?.einstellungen.problemfelder]);
  const gemerkt = auswahl.einstellungen.problemfelder;
  const wahlFelder: FeldWahl[] = [];
  const nimm = (name: string, herkunft?: string) => {
    if (!wahlFelder.some((f) => labelSchluessel(f.name) === labelSchluessel(name))) wahlFelder.push({ name, herkunft });
  };
  laufFelder.forEach((name) => nimm(name));
  [...Object.values(stand).map((s) => s.kategorie), ...neueBuendel.map((n) => n.kategorie)].forEach((name) => name && nimm(name, 'neu angelegt'));
  gemerkt.forEach((name) => nimm(name, 'aus Ihren Einstellungen'));
  const felder = wahlFelder.map((f) => f.name);
  const offen = buendel.filter((b) => !stand[b.id]?.entscheidung).length;
  const gesperrt = !lauf?.warteAufFreigabe || sendet;
  const laeuft = !!lauf && !lauf.fehler && lauf.schritte.bericht !== 'fertig';
  const entscheidungen = Object.fromEntries(buendel.map((b) => [b.id, stand[b.id]?.entscheidung])) as Record<string, Entscheidungswert | undefined>;

  // Zuordnungen in die Form für den Server bringen; solche, deren neues Problem es nicht mehr gibt, fallen weg.
  const zuordnungen: Zuordnung[] = Object.entries(zuordnung).flatMap(([odi, ziel]): Zuordnung[] => {
    if (!ziel.startsWith('neu:')) return [{ odiNumber: Number(odi), ziel: { buendelId: ziel } }];
    const n = neueBuendel.find((x) => `neu:${x.key}` === ziel);
    return n ? [{ odiNumber: Number(odi), ziel: { neu: { label: n.label, kategorie: n.kategorie } } }] : [];
  });
  const konflikte = zuordnungen.filter((z) => 'buendelId' in z.ziel && entscheidungen[z.ziel.buendelId] === 'verworfen').length;
  const bereit = offen === 0 && konflikte === 0;
  // Die Maschine ist durch: Ab jetzt ist der Nutzer dran (oder der Bericht liegt schon vor).
  const durchlaufFertig = !!lauf && !lauf.fehler && (lauf.warteAufFreigabe || lauf.freigabeGesendet || lauf.schritte.bericht === 'fertig');
  const listeKlickbar = durchlaufFertig || !!lauf?.fehler;

  // Nach dem Durchlauf wird die Leiste zur dezenten Zeile, davor ist sie offen.
  useEffect(() => setLeisteOffen(!durchlaufFertig), [durchlaufFertig]);
  useEffect(() => onFertig(durchlaufFertig), [durchlaufFertig, onFertig]);

  const korpus = lauf?.buendel
    ? [
        ...buendel.flatMap((b) => [b.label, b.kategorie, ...(b.zusammenfassung ?? []).map((s) => s.text), ...(b.rueckrufe ?? []).map((r) => r.grund), ...b.beschwerden.flatMap((x) => [x.kurzfassung, x.begruendung, x.original])]),
        ...ausgeschlossen.flatMap((a) => [a.label, a.kurzfassung, a.original]),
        'NHTSA ODI',
        lauf.rueckrufe?.length ? 'Rückruf Kampagne' : '',
      ].join('\n')
    : null;
  useEffect(() => onTexte(korpus), [korpus, onTexte]);

  const zuruecksetzen = () => {
    setStand({});
    setZuordnung({});
    setNeueBuendel([]);
    setSendeFehler(null);
    setSendet(false);
    setListeOffen(false);
    setAusOffen(false);
    setHervor(null);
    setFenster(null);
    setMeldung(null);
  };

  neuRef.current = () => {
    const unfertig = !!lauf && !lauf.fehler && lauf.schritte.bericht !== 'fertig';
    if (unfertig && !window.confirm('Die aktuelle Auswertung ist noch nicht abgeschlossen. Ihre Entscheidungen gehen verloren. Trotzdem neu beginnen?')) return false;
    window.history.replaceState(null, '', window.location.pathname);
    zuruecksetzen();
    setStartFehler(null);
    setRunId(null);
    setLeisteOffen(true);
    window.scrollTo({ top: 0 });
    return true;
  };

  const nummerVon = (id: string) => buendel.findIndex((b) => b.id === id) + 1;
  const zielName = (ziel: string) => (ziel.startsWith('neu:') ? neueBuendel.find((n) => `neu:${n.key}` === ziel)?.label : buendel.find((b) => b.id === ziel)?.label) ?? '';
  const nochOffen = (ohne: string) => {
    const n = buendel.filter((b) => b.id !== ohne && !stand[b.id]?.entscheidung).length;
    return n > 0 ? `Noch ${n} offen.` : 'Alle sind entschieden: Jetzt „Freigabe abschließen“.';
  };
  /** Nimmt alle Zuordnungen zu einem Problem weg und setzt auf Wunsch neue. */
  const ordneNeu = (id: string, odis: number[]) =>
    setZuordnung((z) => {
      const kopie = Object.fromEntries(Object.entries(z).filter(([, ziel]) => ziel !== id)) as Record<number, string>;
      for (const odi of odis) kopie[odi] = id;
      return kopie;
    });

  const bestaetige = (id: string, { kategorie, zugeordnet, merken }: Bestaetigung) => {
    setStand((s) => ({ ...s, [id]: { entscheidung: 'bestaetigt', kategorie } }));
    ordneNeu(id, zugeordnet);
    if (merken) aendere({ ...auswahl, einstellungen: { ...auswahl.einstellungen, problemfelder: [...gemerkt, kategorie] } });
    const dazu = zugeordnet.length > 0 ? `, ${zugeordnet.length} ${zugeordnet.length === 1 ? 'Beschwerde' : 'Beschwerden'} dazugenommen` : '';
    melde(`✓ Problem ${nummerVon(id)} bestätigt${dazu}${merken ? ', Problemfeld für künftige Auswertungen gespeichert' : ''}. ${nochOffen(id)}`);
    setFenster(null);
  };

  const verwerfe = (id: string) => {
    setStand((s) => ({ ...s, [id]: { entscheidung: 'verworfen' } }));
    ordneNeu(id, []);
    melde(`✕ Problem ${nummerVon(id)} verworfen. ${nochOffen(id)}`);
    setFenster(null);
  };

  const nimmZurueck = (id: string) => {
    setStand((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)));
    melde(`Entscheidung zu Problem ${nummerVon(id)} zurückgenommen.`);
  };

  const imFenster = fenster ? buendel.find((b) => b.id === fenster.id) : undefined;

  /** Scrollt zu einem Element, sobald es (nach dem Aufklappen) sichtbar ist. */
  const springe = (id: string) =>
    window.setTimeout(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    }, 60);

  const abrufen = async (fahrzeug: Fahrzeug, einstellungen: Einstellungen) => {
    setStartet(true);
    setStartFehler(null);
    try {
      const id = `lauf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await starteLauf({ runId: id, fahrzeug, einstellungen });
      window.history.replaceState(null, '', `?lauf=${encodeURIComponent(id)}`);
      zuruecksetzen();
      setLeisteOffen(true);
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
    melde(`✓ NHTSA ${odi} zum neuen Problem „${label}“ zugeordnet.`);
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

  /** „Freigabe abschließen“ ist immer klickbar: Fehlt noch etwas, springt es dorthin. */
  const weiterOderAbschliessen = () => {
    const unentschieden = buendel.find((b) => !stand[b.id]?.entscheidung);
    if (unentschieden) {
      setHervor(unentschieden.id);
      springe(`problem-${unentschieden.id}`);
      return;
    }
    const konflikt = zuordnungen.find((z) => 'buendelId' in z.ziel && entscheidungen[z.ziel.buendelId] === 'verworfen');
    if (konflikt) {
      setAusOffen(true);
      springe(`aus-${konflikt.odiNumber}`);
      return;
    }
    void abschliessen();
  };

  // Nach dem Neuladen der Seite stehen die Entscheidungen nur noch im Protokoll.
  const endgueltig = (id: string): BuendelEntscheidung => {
    const e = lauf?.protokoll?.buendel.find((x) => x.id === id);
    return e ? { entscheidung: e.entscheidung, kategorie: e.kategorie } : {};
  };

  const f = lauf?.fahrzeug;
  return (
    <div className={styles.dashboard}>
      <AbrufLeiste
        auswahl={auswahl}
        onAuswahl={aendere}
        startet={startet}
        aktiv={laeuft && !lauf?.warteAufFreigabe}
        fehler={startFehler}
        onAbrufen={abrufen}
        offen={leisteOffen}
        fertig={durchlaufFertig}
        genutzteFelder={lauf?.einstellungen.problemfelder.length}
        onOffen={setLeisteOffen}
      />

      {!runId && (
        <div className={styles.leer}>
          <h2>Noch kein Abruf gestartet</h2>
          <p>Fahrzeug wählen, bei Bedarf unter „Einstellungen“ Menge und Problemfelder anpassen und „Neue Beschwerden abrufen“ klicken. Hier erscheinen dann Fortschritt, Probleme, Freigabe, Bericht und Protokoll.</p>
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
          {lauf?.quelle?.art === 'live' && <p className={styles.leise}>Aktuell bei der NHTSA abgerufen am {datumZeit(lauf.quelle.abgerufenAm)}.</p>}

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
              <h2 id="buendel-titel" className={styles.problemKopf}>
                <button
                  type="button"
                  className={styles.problemLeiste}
                  data-pulsiert={lauf?.warteAufFreigabe && !listeOffen ? 'ja' : undefined}
                  disabled={!listeKlickbar}
                  aria-expanded={listeOffen}
                  onClick={() => setListeOffen(!listeOffen)}
                >
                  <span className={styles.problemZahl}>{buendel.length}</span>
                  <span className={styles.problemText}>
                    <strong>{buendel.length === 1 ? 'Problem gefunden' : 'Probleme gefunden'}, nach Anzahl sortiert</strong>
                    <span>
                      {!listeKlickbar
                        ? 'Gemini schreibt noch die Zusammenfassungen …'
                        : listeOffen
                          ? 'Klicken zum Einklappen'
                          : lauf?.warteAufFreigabe
                            ? 'Jetzt prüfen: Klicken, um alle Probleme auszuklappen'
                            : 'Klicken zum Ausklappen'}
                    </span>
                  </span>
                  <span aria-hidden="true">{listeOffen ? '▼' : '▶'}</span>
                </button>
              </h2>
              {listeOffen && (
              <div className={styles.buendelListe}>
                {buendel.map((b, i) => (
                  <BuendelKarte
                    key={b.id}
                    buendel={b}
                    nummer={i + 1}
                    stand={stand[b.id] ?? endgueltig(b.id)}
                    gesperrt={gesperrt}
                    rueckrufe={lauf?.rueckrufe ?? []}
                    zugeordnet={ausgeschlossen.filter((a) => zuordnung[a.odiNumber] === b.id)}
                    onBestaetigen={() => setFenster({ id: b.id, art: 'bestaetigt' })}
                    onVerwerfen={() => setFenster({ id: b.id, art: 'verworfen' })}
                    onZuruecknehmen={() => nimmZurueck(b.id)}
                    hervor={hervor === b.id && !stand[b.id]?.entscheidung}
                  />
                ))}
              </div>
              )}

              {listeOffen && lauf?.warteAufFreigabe && (
                <div className={zusatz.freigabe} data-stufe={bereit ? 'bereit' : 'offen'}>
                  <p>
                    {offen > 0
                      ? `Noch ${offen} von ${buendel.length} Problemen ohne Entscheidung. Ein Klick auf „Freigabe abschließen“ springt zum nächsten offenen Problem.`
                      : konflikte > 0
                        ? `${konflikte} zugeordnete ${konflikte === 1 ? 'Beschwerde gehört' : 'Beschwerden gehören'} zu einem verworfenen Problem. Bitte unten ändern.`
                        : 'Alle Probleme sind entschieden. Nur bestätigte Probleme kommen in den Bericht.'}
                    {zuordnungen.length > 0 ? ` ${zuordnungen.length} Beschwerden von Hand zugeordnet.` : ''}
                    {ausgeschlossen.length > zuordnungen.length ? (
                      <>
                        {' '}
                        <a
                          href="#ausserhalb"
                          onClick={(e) => {
                            e.preventDefault();
                            setAusOffen(true);
                            springe('ausserhalb');
                          }}
                        >
                          {ausgeschlossen.length - zuordnungen.length} Beschwerden außerhalb unseres Bereichs ansehen
                        </a>
                      </>
                    ) : null}
                  </p>
                  <button type="button" className={styles.knopfHaupt} disabled={sendet} onClick={weiterOderAbschliessen}>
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
          {f && lauf?.rueckrufeStatus && <RueckrufKarte key={runId} fahrzeug={f} rueckrufe={lauf.rueckrufe} status={lauf.rueckrufeStatus} />}
          {ausListe.length > 0 && (
            <AusgeschlosseneKarte
              ausgeschlossen={ausListe}
              buendel={buendel}
              entscheidungen={entscheidungen}
              neueBuendel={neueBuendel}
              zuordnung={zuordnung}
              felder={felder}
              gesperrt={gesperrt}
              onZuordnen={(odi, ziel) => {
                setZuordnung((z) => {
                  const kopie = { ...z };
                  if (ziel) kopie[odi] = ziel;
                  else delete kopie[odi];
                  return kopie;
                });
                melde(ziel ? `✓ NHTSA ${odi} zugeordnet zu „${zielName(ziel)}“.` : `Zuordnung von NHTSA ${odi} aufgehoben.`);
              }}
              onNeuesBuendel={legeNeuesBuendelAn}
              offen={ausOffen}
              onOffen={setAusOffen}
            />
          )}
        </>
      )}

      {fenster && imFenster && !gesperrt && (
        <EntscheidungDialog
          key={`${fenster.id}-${fenster.art}`}
          buendel={imFenster}
          nummer={nummerVon(imFenster.id)}
          art={fenster.art}
          kategorie={stand[imFenster.id]?.kategorie ?? imFenster.kategorie}
          felder={wahlFelder}
          gemerkt={gemerkt}
          ausgeschlossen={ausgeschlossen}
          zuordnung={zuordnung}
          zielName={zielName}
          onBestaetigen={(b) => bestaetige(imFenster.id, b)}
          onVerwerfen={() => verwerfe(imFenster.id)}
          onSchliessen={() => setFenster(null)}
        />
      )}
      <div className={zusatz.toast} role="status" data-sichtbar={meldung ? 'ja' : undefined}>
        {meldung?.text}
      </div>
    </div>
  );
}
