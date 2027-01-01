/**
 * Writes the published mappings as the mapping network sees them, for scripts/train_mapnet.py.
 *
 *   npx vite-node scripts/export_mappings.ts -- mappings.json
 *
 * Every molecule that teaches the mapping (src/lib/mapping.ts) has its graph (src/lib/mapnet.ts), the tiles worth trying
 * with the features that do not depend on other molecules, the keys under which fragments are counted (`others` for the
 * tiles that are not worth trying, which count as fragments that are no bead), the published tiles, all covers as a graph of partial covers, its cluster of similar molecules, and the two folds of
 * scripts/benchmark.ts.
 */
import { writeFileSync } from "node:fs";
import { buildLattice } from "../src/lib/lattice";
import { library } from "../src/lib/library";
import { aroundTile, ATOM_INPUTS, BOND_INPUTS, moleculeGraph } from "../src/lib/mapnet";
import { FEATURES, TileCounts, tileFeatures } from "../src/lib/mapping";
import { tileId } from "../src/lib/tiles";
import { clusters, entriesOf, folds } from "./cv";

const file = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!file) throw new Error("say where the mappings go: npx vite-node scripts/export_mappings.ts -- mappings.json");
const entries = entriesOf(library());
const cluster = clusters(entries);
const random = folds(entries.map((_, i) => i));
const similar = folds(cluster);

// fragments have keys of 53 bits and shapes are texts: number them
const numbers = { wide: new Map<number | string, number>(), env: new Map<number | string, number>(), frag: new Map<number | string, number>(), shape: new Map<number | string, number>() };
const LEVELS = ["wide", "env", "frag", "shape"] as const;
const number = (level: (typeof LEVELS)[number], key: number | string): number => {
  const known = numbers[level].get(key) ?? numbers[level].size;
  numbers[level].set(key, known);
  return known;
};
// mappingProblem tries the small tiles and the shapes that some published mapping uses
const shapes = new Set(entries.flatMap((e) => (e.teaches ? e.s.keys.filter((_, i) => e.s.used[i]).map((k) => k.shape) : [])));
const nothing = new TileCounts();
const worth = entries.map((e) => e.s.tiles.map((t, k) => shapes.has(e.s.keys[k].shape) || (t.atoms.length <= 4 && !t.shared.length)));
entries.forEach((e, i) => e.teaches && e.s.keys.forEach((key, k) => worth[i][k] && LEVELS.forEach((level) => number(level, key[level]))));

const molecules = entries.flatMap((e, i) => {
  if (!e.teaches) return [];
  const { chem, keys, used } = e.s;
  const at = e.s.tiles.flatMap((_, k) => (worth[i][k] ? [k] : []));
  const tiles = at.map((k) => e.s.tiles[k]);
  const lattice = buildLattice(chem, tiles);
  if (!lattice) throw new Error(`${e.s.id}: no set of beads covers this molecule`);
  const place = new Map(tiles.map((t, k) => [tileId(t), k]));
  const { rows } = tileFeatures(chem, e.s.tiles, keys, nothing);
  return [
    {
      id: e.s.id,
      cluster: cluster[i],
      random: random[i],
      similar: similar[i],
      trainable: e.trainable,
      ...moleculeGraph(chem),
      tiles: tiles.map((t) => ({ own: t.atoms.filter((a) => !t.shared.includes(a)), shared: t.shared, around: aroundTile(chem, t) })),
      // without counts the log odds (1 to 4) say nothing and "seen" (5 to 7) is never true: the training script fills them in
      features: at.map((k) => rows[k].filter(([f]) => f === 0 || f > 7)),
      small: tiles.map((t) => Number(t.atoms.length <= 4 && !t.shared.length)),
      keys: at.map((k) => LEVELS.map((level) => number(level, keys[k][level]))),
      others: LEVELS.map((level) => keys.flatMap((key, k) => (worth[i][k] ? [] : (numbers[level].get(key[level]) ?? [])))),
      used: at.map((k) => used[k]),
      published: e.official.map((t) => place.get(tileId(t)) ?? -1),
      covers: { from: [...lattice.from], to: [...lattice.to], tile: [...lattice.tile], second: [...lattice.second], states: lattice.states },
    },
  ];
});
writeFileSync(file, `${JSON.stringify({ atomInputs: ATOM_INPUTS, bondInputs: BOND_INPUTS, tileInputs: FEATURES, keys: LEVELS.map((l) => numbers[l].size), molecules })}\n`);
console.log(`${file}: ${molecules.length} molecules, ${molecules.filter((m) => m.trainable).length} with a mapping that covers every atom, ${molecules.reduce((t, m) => t + m.tiles.length, 0)} tiles, ${new Set(molecules.map((m) => m.cluster)).size} clusters`);
