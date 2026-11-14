import { useCallback, useState } from 'react';
import { FAHRZEUGE, STANDARD_PROBLEMFELDER, ANZAHL_STANDARD, pruefeEinstellungen } from '../gemeinsam/radar';
import type { Einstellungen } from '../gemeinsam/typen';

const SCHLUESSEL = 'beschwerde-radar-einstellungen-v1';

export interface Auswahl {
  /** Index in FAHRZEUGE */
  fahrzeug: number;
  einstellungen: Einstellungen;
}

const STANDARD: Auswahl = { fahrzeug: 0, einstellungen: { anzahl: ANZAHL_STANDARD, problemfelder: STANDARD_PROBLEMFELDER } };

/** Liest die gemerkte Auswahl. Der Speicher des Browsers kann fehlen oder gesperrt sein, dann gilt der Standard. */
function lese(): Auswahl {
  try {
    const roh = JSON.parse(window.localStorage.getItem(SCHLUESSEL) ?? 'null');
    const geprueft = pruefeEinstellungen(roh?.einstellungen);
    if (geprueft.ok && Number.isInteger(roh.fahrzeug) && roh.fahrzeug >= 0 && roh.fahrzeug < FAHRZEUGE.length) {
      return { fahrzeug: roh.fahrzeug, einstellungen: geprueft.einstellungen };
    }
  } catch {
    /* kein gültiger Eintrag */
  }
  return STANDARD;
}

/** Fahrzeug, Menge und Problemfelder, im Browser gemerkt (nur für diese Person, nicht geteilt). */
export function useEinstellungen() {
  const [auswahl, setAuswahl] = useState<Auswahl>(lese);
  const aendere = useCallback((neu: Auswahl) => {
    setAuswahl(neu);
    try {
      window.localStorage.setItem(SCHLUESSEL, JSON.stringify(neu));
    } catch {
      /* ohne Speicher gilt die Einstellung bis zum Neuladen */
    }
  }, []);
  return { auswahl, aendere, standard: STANDARD };
}
