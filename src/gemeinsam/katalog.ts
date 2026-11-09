import type { Karte } from '../cockpit/data/types';

/** Eine Gestaltungsvorgabe, wie sie die KI und das Dashboard sehen. */
export interface KatalogEintrag {
  id: string;
  vorgabe: string;
  kategorie: string;
  regel: string;
  /** Wie sich ein Verstoß im Cockpit äußert (Text der Inversion aus dem Cockpit Lab). */
  verstoss: string;
  korrekt: string;
  quelle: string;
  pruefbarkeit: 'visuell' | 'nicht-visuell';
}

/** Prüfkatalog aus den Karten des Cockpit Lab. Nicht visuell prüfbare Vorgaben sind gekennzeichnet. */
export function baueKatalog(karten: Karte[]): KatalogEintrag[] {
  return karten.map((k) => ({
    id: k.id,
    vorgabe: k.vorgabe,
    kategorie: k.kategorie,
    regel: k.regel,
    verstoss: k.sabotage,
    korrekt: k.korrekt,
    quelle: k.quelle,
    pruefbarkeit: k.pruefbarkeit ?? 'visuell',
  }));
}
