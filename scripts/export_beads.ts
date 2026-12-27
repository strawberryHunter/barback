/**
 * Writes the published beads as the graph neural network sees them, for scripts/train_types.py.
 *
 *   npx vite-node scripts/export_beads.ts -- beads.json
 *
 * Every bead has its graph (src/lib/typenet.ts), its type, its molecule and a number that beads with the same atoms in
 * the same surroundings have in common, so that a series of nucleotides does not count forty times. Every molecule has
 * the two folds of scripts/benchmark.ts, so that the network can be tested on molecules it has not seen.
 */
import { writeFileSync } from "node:fs";
import { beadCharges } from "../src/lib/automap";
import { library } from "../src/lib/library";
import { publishedTiles } from "../src/lib/mapping";
import { ATOM_FEATURES, BOND_KINDS, beadGraph, EXTRA } from "../src/lib/typenet";
import { atomLabels } from "../src/lib/tiles";
import { profileKey, typedBeads } from "../src/lib/typing";
import { clusters, entriesOf, folds } from "./cv";

const file = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!file) throw new Error("say where the beads go: npx vite-node scripts/export_beads.ts -- beads.json");
const molecules = library();
const entries = entriesOf(molecules);
const random = folds(entries.map((_, i) => i));
const similar = folds(clusters(entries));
const typed = typedBeads(molecules);
const same = new Map<string, number>();
let next = 0;
const beads = molecules.flatMap((m, molecule) => {
  const tiles = publishedTiles(m);
  const types = m.beads.filter((b) => b.atoms.length).map((b) => b.type);
  const charges = beadCharges(m.chem, tiles);
  const labels = atomLabels(m.chem);
  return tiles.map((tile, k) => {
    const { type, molecule: owner, profile } = typed[next++];
    if (owner !== molecule || type !== types[k]) throw new Error(`${m.id}: bead ${k + 1} is out of step with the beads that vote`);
    const key = profileKey(profile);
    if (!same.has(key)) same.set(key, same.size);
    return { molecule, type, same: same.get(key)!, ...beadGraph(m.chem, tile, charges[k], labels) };
  });
});
if (next !== typed.length) throw new Error(`${next} beads written, ${typed.length} beads vote`);
writeFileSync(file, `${JSON.stringify({ atomFeatures: ATOM_FEATURES, bondKinds: BOND_KINDS, extra: EXTRA, molecules: molecules.map((m, i) => ({ id: `${m.src}:${m.id}`, random: random[i], similar: similar[i] })), beads })}\n`);
console.log(`${file}: ${beads.length} beads of ${molecules.length} molecules, ${same.size} different ones, ${new Set(beads.map((b) => b.type)).size} types, at most ${Math.max(...beads.map((b) => b.atoms.length))} atoms a bead`);
