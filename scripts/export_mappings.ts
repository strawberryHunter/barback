/**
 * Writes the published mappings as the mapping network sees them, for scripts/train_mapnet.py.
 *
 *   npx vite-node scripts/export_mappings.ts -- mappings.json [made.json]
 *
 * Every molecule that teaches the mapping (src/lib/mapping.ts) has its graph (src/lib/mapnet.ts), the tiles worth trying
 * with the features that do not depend on other molecules, the keys under which fragments are counted (`others` for the
 * tiles that are not worth trying, which count as fragments that are no bead), the published tiles, all covers as a graph of partial covers, its cluster of similar molecules, and the two folds of
 * scripts/benchmark.ts.
 *
 * With a file of molecules that scripts/make_molecules.py made, those are written too. Nobody has modelled them, so
 * they carry no mapping; what they carry is the beads of the published molecule they come from that the change does
 * not touch (no atom of the bead is changed or within KEEP_AWAY bonds of a changed atom). The training script asks
 * for a mapping that holds those beads, and nothing more. `parents` says which published molecules it comes from, so
 * that a fold can leave out everything that comes from a molecule it hides.
 */
import { writeFileSync } from "node:fs";
import { buildLattice } from "../src/lib/lattice";
import { library } from "../src/lib/library";
import { aroundTile, ATOM_INPUTS, BOND_INPUTS, moleculeGraph } from "../src/lib/mapnet";
import { FEATURES, TileCounts, tileFeatures } from "../src/lib/mapping";
import { allTiles, TileMaker } from "../src/lib/tiles";
import { chemOfMade, keptBeads, readMade } from "./made";
import { tileId } from "../src/lib/tiles";
import { clusters, entriesOf, folds } from "./cv";

const [file, madeFile] = process.argv.slice(2).filter((a) => a !== "--");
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

interface Written {
  id: string;
  cluster: number;
  trainable: boolean;
  made?: { how: string; parents: number[]; hold: number[] };
  tiles: unknown[];
  [more: string]: unknown;
}

const molecules: Written[] = entries.flatMap((e, i) => {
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
      at: i,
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
if (madeFile) {
  const made = readMade(madeFile);
  let without = 0;
  let known = 0;
  for (const m of made) {
    const chem = chemOfMade(m);
    const tiles = allTiles(chem);
    const maker = new TileMaker(chem);
    const keys = tiles.map((t) => maker.keys(t));
    const worth = tiles.map((t, k) => shapes.has(keys[k].shape) || (t.atoms.length <= 4 && !t.shared.length));
    const at = tiles.flatMap((_, k) => (worth[k] ? [k] : []));
    const taken = at.map((k) => tiles[k]);
    const lattice = buildLattice(chem, taken);
    if (!lattice) {
      without += 1;
      continue;
    }
    const place = new Map(taken.map((t, k) => [tileId(t), k]));
    const hold = keptBeads(m, chem).flatMap((t) => {
      const k = place.get(tileId(t));
      return k === undefined ? [] : [k];
    });
    if (!hold.length) {
      without += 1;
      continue;
    }
    known += hold.length;
    const { rows } = tileFeatures(chem, tiles, keys, nothing);
    molecules.push({
      id: m.id,
      at: -1,
      cluster: -1,
      random: -1,
      similar: -1,
      trainable: false,
      made: { how: m.how, parents: m.parents, hold },
      ...moleculeGraph(chem),
      tiles: taken.map((t) => ({ own: t.atoms.filter((a) => !t.shared.includes(a)), shared: t.shared, around: aroundTile(chem, t) })),
      features: at.map((k) => rows[k].filter(([f]) => f === 0 || f > 7)),
      small: taken.map((t) => Number(t.atoms.length <= 4 && !t.shared.length)),
      keys: at.map((k) => LEVELS.map((level) => number(level, keys[k][level]))),
      others: LEVELS.map((level) => keys.flatMap((key, k) => (worth[k] ? [] : (numbers[level].get(key[level]) ?? [])))),
      used: at.map(() => 0),
      published: [],
      covers: { from: [...lattice.from], to: [...lattice.to], tile: [...lattice.tile], second: [...lattice.second], states: lattice.states },
    });
  }
  console.log(`${madeFile}: ${made.length - without} of ${made.length} made molecules hold ${known} beads of their published parents; ${without} hold none`);
}

writeFileSync(file, `${JSON.stringify({ atomInputs: ATOM_INPUTS, bondInputs: BOND_INPUTS, tileInputs: FEATURES, keys: LEVELS.map((l) => numbers[l].size), molecules })}\n`);
const real = molecules.filter((m) => !m.made);
console.log(`${file}: ${real.length} molecules, ${real.filter((m) => m.trainable).length} with a mapping that covers every atom, ${molecules.reduce((t, m) => t + m.tiles.length, 0)} tiles, ${new Set(real.map((m) => m.cluster)).size} clusters`);
