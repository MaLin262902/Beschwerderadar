/**
 * Fachbegriffe, die in den Beschwerden und im Bericht vorkommen. Zur Orientierung für alle, die nicht täglich mit Fahrzeugtechnik arbeiten.
 * Die Erklärungen sind kurz gehalten und von Hand geschrieben, nicht von der KI. Vor der Verwendung in einer Präsentation bitte prüfen.
 */
export interface Begriff {
  begriff: string;
  /** Ausgeschrieben oder übersetzt */
  lang?: string;
  gruppe: 'Assistenz und Fahren' | 'Cockpit und HMI' | 'Fahrzeugtechnik' | 'Behörden und Daten';
  text: string;
}

export const GLOSSAR_GRUPPEN: Begriff['gruppe'][] = ['Assistenz und Fahren', 'Cockpit und HMI', 'Fahrzeugtechnik', 'Behörden und Daten'];

export const GLOSSAR: Begriff[] = [
  // Assistenz und Fahren
  { begriff: 'ADAS', lang: 'Advanced Driver Assistance Systems', gruppe: 'Assistenz und Fahren', text: 'Sammelbegriff für Fahrerassistenzsysteme wie Abstandstempomat, Spurhalteassistent und Notbremsassistent. Der Fahrer bleibt verantwortlich.' },
  { begriff: 'FSD', lang: 'Full Self-Driving', gruppe: 'Assistenz und Fahren', text: 'Markenname von Tesla für ein Paket an Assistenzfunktionen (Beta). Trotz des Namens kein autonomes Fahren: Der Fahrer muss jederzeit eingreifen können.' },
  { begriff: 'Autopilot', gruppe: 'Assistenz und Fahren', text: 'Markenname von Tesla für Abstandstempomat und Spurführung. Ein Assistenzsystem der Stufe 2, kein selbstfahrendes Auto.' },
  { begriff: 'Autonomiestufen (SAE Level 0 bis 5)', gruppe: 'Assistenz und Fahren', text: 'Einteilung nach SAE J3016: 0 keine Automatisierung, 1 und 2 Assistenz (Fahrer überwacht), 3 bedingt automatisiert, 4 hoch automatisiert, 5 vollautomatisiert.' },
  { begriff: 'ACC', lang: 'Adaptive Cruise Control, Abstandsregeltempomat', gruppe: 'Assistenz und Fahren', text: 'Hält eine eingestellte Geschwindigkeit und bremst oder beschleunigt selbst, um den Abstand zum Vordermann zu halten.' },
  { begriff: 'LKA / LKAS', lang: 'Lane Keeping Assist, Spurhalteassistent', gruppe: 'Assistenz und Fahren', text: 'Erkennt Fahrbahnmarkierungen und lenkt sanft gegen, wenn das Fahrzeug die Spur verlässt.' },
  { begriff: 'AEB', lang: 'Automatic Emergency Braking, Notbremsassistent', gruppe: 'Assistenz und Fahren', text: 'Bremst selbstständig, wenn eine Kollision droht und der Fahrer nicht reagiert.' },
  { begriff: 'Phantombremsung', lang: 'Phantom Braking', gruppe: 'Assistenz und Fahren', text: 'Das Fahrzeug bremst plötzlich ohne erkennbaren Grund, weil ein Assistenzsystem ein Hindernis zu erkennen glaubt. In US-Beschwerden häufig.' },
  { begriff: 'FCW', lang: 'Forward Collision Warning, Kollisionswarnung', gruppe: 'Assistenz und Fahren', text: 'Warnt optisch und akustisch vor einer drohenden Auffahrkollision.' },
  { begriff: 'BSM / BSW', lang: 'Blind Spot Monitoring, Totwinkelassistent', gruppe: 'Assistenz und Fahren', text: 'Warnt vor Fahrzeugen im toten Winkel, meist mit Leuchte im Außenspiegel.' },
  { begriff: 'RCTA', lang: 'Rear Cross Traffic Alert, Querverkehrswarner hinten', gruppe: 'Assistenz und Fahren', text: 'Warnt beim Rückwärtsausparken vor querendem Verkehr.' },
  { begriff: 'DMS', lang: 'Driver Monitoring System, Fahrerüberwachung', gruppe: 'Assistenz und Fahren', text: 'Kamera oder Sensor prüft, ob der Fahrer aufmerksam ist, und warnt bei Ablenkung oder Müdigkeit.' },
  { begriff: 'Hands-on-Erkennung', gruppe: 'Assistenz und Fahren', text: 'Das Fahrzeug erkennt, ob die Hände am Lenkrad sind, und fordert sonst dazu auf. Meldungen dazu sind ein häufiges HMI-Thema.' },
  { begriff: 'Einparkassistent', lang: 'Park Assist', gruppe: 'Assistenz und Fahren', text: 'Lenkt (und teils bremst) selbstständig beim Einparken. Zeigt den Zustand meist im Display an.' },
  { begriff: 'Verkehrszeichenerkennung', lang: 'Traffic Sign Recognition', gruppe: 'Assistenz und Fahren', text: 'Liest Verkehrsschilder per Kamera und zeigt zum Beispiel das erlaubte Tempo im Kombiinstrument.' },

  // Cockpit und HMI
  { begriff: 'HMI', lang: 'Human-Machine Interface, Mensch-Maschine-Schnittstelle', gruppe: 'Cockpit und HMI', text: 'Alles, womit Fahrer und Fahrzeug kommunizieren: Anzeigen, Tasten, Touchscreen, Sprache, Warnungen, Geräusche.' },
  { begriff: 'HUD', lang: 'Head-up-Display', gruppe: 'Cockpit und HMI', text: 'Projiziert Informationen wie Tempo oder Navigationshinweise in das Blickfeld des Fahrers auf die Windschutzscheibe.' },
  { begriff: 'Kombiinstrument', lang: 'Instrument Cluster', gruppe: 'Cockpit und HMI', text: 'Anzeige hinter dem Lenkrad mit Tempo, Warnleuchten und Fahrzeugstatus. Heute meist ein Display statt Zeigerinstrumente.' },
  { begriff: 'Infotainment', gruppe: 'Cockpit und HMI', text: 'Zentrales System für Navigation, Medien, Telefon und Fahrzeugeinstellungen, meist mit Touchscreen in der Mittelkonsole.' },
  { begriff: 'Kontrollleuchte (Telltale)', gruppe: 'Cockpit und HMI', text: 'Symbol im Kombiinstrument, das einen Zustand oder eine Störung anzeigt, etwa Airbag oder Motor. Farben und Bedeutung sind teils vorgeschrieben.' },
  { begriff: 'Lenkstockhebel', lang: 'Stalk', gruppe: 'Cockpit und HMI', text: 'Hebel am Lenkrad für Blinker, Scheibenwischer oder Gangwahl. Bei manchen Modellen fehlen sie oder sind anders belegt, was zu Beschwerden führt.' },
  { begriff: 'Sprachassistent', lang: 'Voice Control', gruppe: 'Cockpit und HMI', text: 'Bedienung per gesprochenem Befehl, zum Beispiel für Navigation, Telefon oder Klimaanlage.' },
  { begriff: 'Fahrerablenkung', lang: 'Driver Distraction', gruppe: 'Cockpit und HMI', text: 'Alles, was Blick, Hände oder Gedanken vom Fahren abzieht. Ein Hauptargument gegen Bedienung rein über Touchscreen.' },
  { begriff: 'Blickabwendung', gruppe: 'Cockpit und HMI', text: 'Zeit, in der der Fahrer nicht auf die Straße schaut, zum Beispiel beim Bedienen eines Menüs. Je kürzer, desto besser.' },
  { begriff: 'Haptik', gruppe: 'Cockpit und HMI', text: 'Spürbare Rückmeldung einer Bedienung, etwa der Druckpunkt einer Taste. Touchscreens haben davon wenig.' },
  { begriff: 'Warnhierarchie', gruppe: 'Cockpit und HMI', text: 'Ordnung der Warnungen nach Dringlichkeit: Wichtiges muss auffallen, Unwichtiges darf nicht ablenken.' },
  { begriff: 'Bedienkonzept (UX)', lang: 'User Experience', gruppe: 'Cockpit und HMI', text: 'Wie verständlich, schnell und fehlerfrei sich ein Fahrzeug bedienen lässt.' },

  // Fahrzeugtechnik
  { begriff: 'OTA', lang: 'Over-the-Air-Update', gruppe: 'Fahrzeugtechnik', text: 'Software-Update des Fahrzeugs über Mobilfunk oder WLAN, ohne Werkstatt. Kann Funktionen auch verändern oder Fehler einführen.' },
  { begriff: 'One-Pedal-Drive', lang: 'One-Pedal-Driving', gruppe: 'Fahrzeugtechnik', text: 'Beim Loslassen des Fahrpedals bremst das Elektroauto stark über die Rekuperation, bis zum Stillstand. Das Bremspedal wird seltener gebraucht.' },
  { begriff: 'Rekuperation', gruppe: 'Fahrzeugtechnik', text: 'Rückgewinnung von Bremsenergie: Der Motor wirkt als Generator und lädt die Batterie.' },
  { begriff: 'BEV', lang: 'Battery Electric Vehicle', gruppe: 'Fahrzeugtechnik', text: 'Reines Elektrofahrzeug ohne Verbrennungsmotor.' },
  { begriff: 'Steuergerät (ECU)', lang: 'Electronic Control Unit', gruppe: 'Fahrzeugtechnik', text: 'Kleiner Computer im Fahrzeug für eine Aufgabe, etwa Motor, Bremsen oder Display. Moderne Autos haben dutzende.' },
  { begriff: 'CAN-Bus', gruppe: 'Fahrzeugtechnik', text: 'Datenleitung, über die Steuergeräte im Fahrzeug miteinander sprechen. Störungen zeigen sich oft als mehrere Fehlermeldungen gleichzeitig.' },
  { begriff: 'Sensorfusion', gruppe: 'Fahrzeugtechnik', text: 'Zusammenführen von Kamera, Radar und weiteren Sensoren zu einem Bild der Umgebung.' },
  { begriff: 'Radar, Lidar, Ultraschall', gruppe: 'Fahrzeugtechnik', text: 'Sensoren der Assistenzsysteme: Radar misst Abstand und Tempo per Funkwellen, Lidar per Laserlicht, Ultraschall nur im Nahbereich (Einparken).' },
  { begriff: 'GPS / GNSS', lang: 'Satellitennavigation', gruppe: 'Fahrzeugtechnik', text: 'Positionsbestimmung per Satellit. Ungenaue oder fehlende Position kann Navigation und manche Assistenzfunktionen stören.' },
  { begriff: '12-Volt-Bordnetz', gruppe: 'Fahrzeugtechnik', text: 'Kleine Batterie und Stromversorgung für Elektronik, auch im Elektroauto. Fällt sie aus, können viele Anzeigen gleichzeitig ausgehen.' },

  // Behörden und Daten
  { begriff: 'NHTSA', lang: 'National Highway Traffic Safety Administration', gruppe: 'Behörden und Daten', text: 'US-Verkehrssicherheitsbehörde. Sie veröffentlicht Beschwerden von Fahrern, Untersuchungen und Rückrufe zu Fahrzeugen.' },
  { begriff: 'ODI-Nummer', lang: 'Office of Defects Investigation', gruppe: 'Behörden und Daten', text: 'Laufende Nummer einer Beschwerde bei der NHTSA. In Honberg Insight steht sie als „NHTSA 1234567“ bei jeder Beschwerde und als Quelle.' },
  { begriff: 'Rückruf', lang: 'Recall', gruppe: 'Behörden und Daten', text: 'Der Hersteller muss ein erkanntes Sicherheitsproblem kostenlos beheben. Auch reine Software-Updates (OTA) können ein Rückruf sein.' },
  { begriff: 'Kampagnennummer', lang: 'NHTSA Campaign Number', gruppe: 'Behörden und Daten', text: 'Kennung eines Rückrufs, zum Beispiel 22V844 (Jahr, V für Fahrzeug, laufende Nummer).' },
  { begriff: 'TSB', lang: 'Technical Service Bulletin', gruppe: 'Behörden und Daten', text: 'Mitteilung des Herstellers an Werkstätten zu bekannten Problemen und ihrer Behebung. Kein Rückruf.' },
  { begriff: 'FMVSS', lang: 'Federal Motor Vehicle Safety Standards', gruppe: 'Behörden und Daten', text: 'US-Sicherheitsvorschriften für Fahrzeuge. Rückrufe nennen oft die verletzte Nummer.' },
  { begriff: 'KBA', lang: 'Kraftfahrt-Bundesamt', gruppe: 'Behörden und Daten', text: 'Deutsche Behörde für Zulassung und Rückrufe. Das Gegenstück zur NHTSA, veröffentlicht aber keine Einzelbeschwerden.' },
  { begriff: 'Euro NCAP', gruppe: 'Behörden und Daten', text: 'Europäisches Verbraucherprogramm, das Fahrzeuge in Crashtests und bei Assistenzsystemen bewertet.' },
];
