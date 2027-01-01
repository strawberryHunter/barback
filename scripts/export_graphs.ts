/**
 * Writes the published molecules as plain graphs, for scripts/make_molecules.py.
 *
 *   npx vite-node scripts/export_graphs.ts -- graphs.json
 *
 * Every molecule has its heavy atoms (element, hydrogens, formal charge), its bonds with their order in one Kekule
 * structure, its cluster of similar molecules and its two folds, so that what is made from it can be left out with it.
 */
import { writeFileSync } from "node:fs";
import { library } from "../src/lib/library";
import { clusters, entriesOf, folds } from "./cv";

const file = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!file) throw new Error("say where the graphs go: npx vite-node scripts/export_graphs.ts -- graphs.json");
const molecules = library();
const entries = entriesOf(molecules);
const cluster = clusters(entries);
const similar = folds(cluster);
const random = folds(entries.map((_, i) => i));
const graphs = molecules.map((m, i) => ({
  key: `${m.src}:${m.id}`,
  atoms: m.chem.atoms.map((a, k) => [a.el, a.nH, m.chem.q[k]]),
  bonds: m.chem.bonds.map(([a, b], k) => [a, b, m.chem.order[k]]),
  cluster: cluster[i],
  similar: similar[i],
  random: random[i],
}));
writeFileSync(file, `${JSON.stringify(graphs)}\n`);
console.log(`${file}: ${graphs.length} molecules, ${graphs.reduce((t, g) => t + g.atoms.length, 0)} heavy atoms, ${new Set(cluster).size} clusters`);
