import { leereSchritte, type Lauf } from '../gemeinsam/typen';

/**
 * Beispieldaten nur für die Vorschau (Adresse mit ?vorschau). Das Dashboard blendet dabei einen Hinweis ein:
 * Es ist kein echter Lauf. Die Befunde sind erfunden, der Referenzfall ist der echte Datensatz 24V051 der NHTSA.
 */
export function vorschauLauf(): Lauf {
  const jetzt = new Date().toISOString();
  return {
    runId: 'vorschau',
    gestartet: jetzt,
    aktualisiert: jetzt,
    beschreibung: 'Beispiel für die Vorschau.',
    eingebaut: ['kontrast', 'akustik'],
    hatBild: false,
    schritte: { ...leereSchritte(), hochgeladen: 'fertig', 'ki-pruefung': 'fertig', inversion: 'fertig', rueckrufsuche: 'fertig', bewertung: 'fertig', freigabe: 'laeuft' },
    vorgaben: [
      { id: 'kontrast', bewertung: 'verletzt', grundlage: 'bild', begruendung: 'Beispiel: Die Warnleuchten sind sehr klein beschriftet.', beleg: 'Beispiel: Statusleiste unter dem Tacho', bereich: [700, 40, 780, 700] },
      { id: 'farblogik', bewertung: 'erfuellt', grundlage: 'bild', begruendung: 'Beispiel.', beleg: 'Beispiel.' },
      { id: 'akustik', bewertung: 'unklar', grundlage: 'beschreibung', begruendung: 'Beispiel: Die Beschreibung nennt keine Töne.', beleg: 'Beispiel.' },
    ],
    gesamteindruck: 'Beispieldaten für die Vorschau, keine echte Bewertung.',
    befunde: [
      {
        id: 'b1',
        vorgabeId: 'kontrast',
        vorgabe: 'Kontrast und Lesbarkeit',
        bewertung: 'verletzt',
        begruendung: 'Beispiel: Ziffern und Beschriftungen sind klein und grau auf schwarzem Grund.',
        beleg: 'Beispiel: Statusleiste unter dem Tacho.',
        bereich: [700, 40, 780, 700],
        szenario: {
          titel: 'Beispiel: Warnleuchte wird übersehen',
          ablauf: 'Beispiel: Die Fahrerin erkennt auf der Autobahn den Text der Bremswarnleuchte nicht und fährt weiter.',
          folge: 'Beispiel: Längerer Bremsweg, Auffahrunfall.',
        },
        schwere: 4,
        wahrscheinlichkeit: 3,
        risiko: 'hoch',
        risikoBegruendung: 'Schwere 4 mal Wahrscheinlichkeit 3 = 12 (Beispiel)',
        rueckrufStatus: 'keiner',
        rueckruf: null,
        suchbegriffe: ['instrument cluster', 'warning light'],
      },
    ],
    referenzfall: {
      status: 'abgerufen',
      hinweis: 'Über die Kampagnennummer abgerufen, nicht gesucht.',
      rueckruf: {
        kampagne: '24V051000',
        hersteller: 'Tesla, Inc.',
        fahrzeug: 'Model S, X, 3, Y, Cybertruck',
        komponente: 'ELECTRICAL SYSTEM: INSTRUMENT CLUSTER/PANEL',
        zusammenfassung:
          'An incorrect font size is displayed on the instrument panel for the Brake, Park, and Antilock Brake System (ABS) warning lights.',
        folge: 'Warning lights with a smaller font size can make critical safety information on the instrument panel difficult to read, increasing the risk of a crash.',
        betroffeneFahrzeuge: 2193869,
        datum: '30.01.2024',
        url: 'https://www.nhtsa.gov/recalls?nhtsaId=24V051',
      },
    },
    warteAufFreigabe: true,
    freigabeGesendet: false,
    protokoll: null,
    protokollDatei: null,
    modell: 'Vorschau',
    fehler: null,
  };
}
