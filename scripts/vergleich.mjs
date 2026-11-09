/**
 * Messmodus, Teil 2: Vergleicht ausgefüllte CSV-Dateien mit der Einordnung der KI (aus dem Prüfprotokoll eines Laufs).
 * Ausgabe: prozentuale Übereinstimmung und Cohens Kappa für "Bedienproblem" und "Kategorie", Mensch gegen KI und
 * (bei zwei Dateien) Mensch gegen Mensch. Schreibt zusätzlich messung/auswertung.md.
 * Aufruf: npm run vergleich -- --protokoll protokolle/protokoll-....json --mensch1 messung/a.csv [--mensch2 messung/b.csv]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { urteileAusCsv, urteileAusEinordnungen, vergleiche } from '../src/gemeinsam/messung.ts';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wert = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
if (!wert('--protokoll') || !wert('--mensch1')) {
  console.error('Aufruf: npm run vergleich -- --protokoll <protokoll.json> --mensch1 <a.csv> [--mensch2 <b.csv>]');
  process.exit(1);
}

const protokoll = JSON.parse(readFileSync(wert('--protokoll'), 'utf-8'));
const ki = urteileAusEinordnungen(protokoll.einordnungen);
const menschen = [wert('--mensch1'), wert('--mensch2')].filter(Boolean).map((datei) => {
  const r = urteileAusCsv(readFileSync(datei, 'utf-8'));
  return { name: path.basename(datei), ...r };
});

const prozent = (x) => (Number.isNaN(x) ? 'nicht definiert' : `${(x * 100).toFixed(1).replace('.', ',')} %`);
const kappa = (x) => (Number.isNaN(x) ? 'nicht definiert' : x.toFixed(2).replace('.', ','));
const zeilen = ['# Auswertung Mensch und KI', '', `Lauf ${protokoll.runId}, Modell ${protokoll.modell}, ${protokoll.fahrzeug.make} ${protokoll.fahrzeug.model} ${protokoll.fahrzeug.modelYear}`, ''];
const tabelle = ['| Vergleich | Beschwerden | Bedienproblem: Übereinstimmung | Kappa | Kategorie: Übereinstimmung | Kappa |', '|---|---|---|---|---|---|'];

const zeile = (titel, a, b) => {
  const v = vergleiche(a, b);
  tabelle.push(`| ${titel} | ${v.n} | ${prozent(v.bedienproblem.uebereinstimmung)} | ${kappa(v.bedienproblem.kappa)} | ${prozent(v.kategorie.uebereinstimmung)} | ${kappa(v.kategorie.kappa)} |`);
};
menschen.forEach((m, i) => zeile(`Mensch ${i + 1} gegen KI`, m.urteile, ki));
if (menschen.length === 2) zeile('Mensch 1 gegen Mensch 2', menschen[0].urteile, menschen[1].urteile);

zeilen.push(...tabelle, '');
menschen.forEach((m, i) => {
  zeilen.push(`Mensch ${i + 1} (${m.name}): ${m.urteile.size} Beschwerden beurteilt, ${m.leer} leer gelassen${m.probleme.length ? `, ${m.probleme.length} nicht lesbar` : ''}.`);
  for (const p of m.probleme) zeilen.push(`  - ${p}`);
});
zeilen.push('', 'Kappa: 1 = vollständige Übereinstimmung, 0 = so viel wie zufällig zu erwarten, negativ = weniger. Es zählen nur Beschwerden, die beide Seiten beurteilt haben.');

const text = zeilen.join('\n');
console.log(text);
writeFileSync(path.join(wurzel, 'messung', 'auswertung.md'), text + '\n', 'utf-8');
