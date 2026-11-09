/**
 * Referenzfall aus Beleg 1: Tesla-Rückruf 24V-051 (Warnleuchten für Bremse, Park und ABS mit zu kleiner Schrift,
 * rund 2,19 Mio. Fahrzeuge). Er wird über seine Kampagnennummer bei der NHTSA abgerufen, nicht über die Suche
 * gefunden, und im Dashboard immer als „Referenzfall“ gekennzeichnet.
 */
export const REFERENZFALL = {
  kampagne: '24V051',
  /** Vorgaben, zu denen der Referenzfall als Einordnung angezeigt wird. */
  fuerVorgaben: ['kontrast'],
  beleg: 'Beleg 1',
} as const;

/** Fahrzeuge, für die die Rückrufsuche läuft. Änderbar; die Auswahl steht im Prüfprotokoll nicht als Treffer, sondern als Suchraum. */
export const SUCHFAHRZEUGE = [
  { make: 'Tesla', model: 'Model 3', modelYear: 2023 },
  { make: 'Tesla', model: 'Model Y', modelYear: 2023 },
  { make: 'Ford', model: 'Mustang Mach-E', modelYear: 2023 },
  { make: 'Volkswagen', model: 'ID.4', modelYear: 2023 },
  { make: 'Hyundai', model: 'Ioniq 5', modelYear: 2023 },
  { make: 'Chevrolet', model: 'Bolt EV', modelYear: 2023 },
] as const;
