/**
 * Messmodus, Teil 1: Exportiert die 50 Beschwerden eines Fahrzeugs als CSV mit leeren Spalten für die manuelle Einordnung.
 * Standard: dieselben Beschwerden wie im letzten Lauf (Zwischenspeicher cache/). Mit --live frisch von der NHTSA.
 * Aufruf: npm run export-csv -- [--fahrzeug "Ford|Mustang Mach-E|2022"] [--live]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csvExport } from '../src/gemeinsam/messung.ts';
import { ANZAHL_STANDARD, FAHRZEUGE, STANDARD_PROBLEMFELDER, fahrzeugSchluessel, neuesteBeschwerden, normalisiereBeschwerden } from '../src/gemeinsam/radar.ts';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wert = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

let fahrzeug = FAHRZEUGE[0];
if (wert('--fahrzeug')) {
  const [make, model, jahr] = wert('--fahrzeug').split('|');
  fahrzeug = { make, model, modelYear: Number(jahr) };
}
const schluessel = fahrzeugSchluessel(fahrzeug);
const cacheDatei = path.join(wurzel, 'cache', `${schluessel}.json`);

let beschwerden;
let herkunft;
if (!args.includes('--live') && existsSync(cacheDatei)) {
  const cache = JSON.parse(readFileSync(cacheDatei, 'utf-8'));
  beschwerden = neuesteBeschwerden(cache.beschwerden, ANZAHL_STANDARD);
  herkunft = `Zwischenspeicher vom ${cache.abgerufenAm}`;
} else {
  const url = `https://api.nhtsa.gov/complaints/complaintsByVehicle?make=${encodeURIComponent(fahrzeug.make)}&model=${encodeURIComponent(fahrzeug.model)}&modelYear=${fahrzeug.modelYear}`;
  const antwort = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!antwort.ok) throw new Error(`NHTSA antwortet mit HTTP ${antwort.status}. Erst einen Lauf im Dashboard machen (füllt den Zwischenspeicher).`);
  beschwerden = neuesteBeschwerden(normalisiereBeschwerden((await antwort.json()).results), ANZAHL_STANDARD);
  herkunft = 'frisch von der NHTSA';
}

mkdirSync(path.join(wurzel, 'messung'), { recursive: true });
const ziel = path.join(wurzel, 'messung', `beschwerden-${schluessel}.csv`);
writeFileSync(ziel, csvExport(beschwerden), 'utf-8');
writeFileSync(path.join(wurzel, 'messung', 'kategorien.txt'), STANDARD_PROBLEMFELDER.join('\n') + '\n', 'utf-8');
console.log(`${beschwerden.length} Beschwerden (${herkunft}) nach ${path.relative(wurzel, ziel)} geschrieben.`);
console.log('Spalte "Bedienproblem (ja/nein)" ausfüllen (ja = im Bereich Cockpit und HMI). Bei "ja" zusätzlich das Problemfeld, erlaubte Werte in messung/kategorien.txt.');
