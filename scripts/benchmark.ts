/**
 * How often Barback finds the published mapping and bead types of molecules it has not seen.
 *
 *   npx vite-node scripts/benchmark.ts -- random nets  ten folds of molecules
 *   npx vite-node scripts/benchmark.ts -- similar nets ten folds, molecules with similar fragments stay together
 *   npx vite-node scripts/benchmark.ts -- external f   molecules of another data set (JSON in the format of library.json)
 *
 * For every test molecule the fragment counts, the network that cuts it into beads, the beads that vote for types and
 * the network that names types come from the other folds only; `nets` is the folder with the networks and the trees of
 * the folds (scripts/train_mapnet.py, scripts/train_types.py and scripts/train_trees.py, --folds random and --folds
 * similar). The log-linear weights, fitted to the other folds as well, are the simpler way to compare with. Writes
 * validation/benchmark-<name>.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { autoMap, createEngine, findPublished, typeTile, beadCharges, type Engine } from "../src/lib/automap";
import { pairTiles, sameMapping } from "../src/lib/compare";
import { library, type LibraryMolecule } from "../src/lib/library";
import { readMapNet, tileScores, type MapNetFile } from "../src/lib/mapnet";
import { mappingProblem, publishedTiles, solve, solveScored, TileCounts } from "../src/lib/mapping";
import { perceive } from "../src/lib/perceive";
import type { Tile } from "../src/lib/tiles";
import { readTypeNet, type TypeNetFile } from "../src/lib/typenet";
import { readTypeTrees, type TypeTreesFile } from "../src/lib/typetrees";
import { splitType, typedBeads } from "../src/lib/typing";
import { clusters, entriesOf, fit, folds, FOLDS, prepare, SIMILAR } from "./cv";

/** The polarity ladder of Martini 3, to say how far a wrong type is from the published one. */
export const LADDER = ["P6", "P5", "P4", "P3", "P2", "P1", "N6", "N5", "N4", "N3", "N2", "N1", "C6", "C5", "C4", "C3", "C2", "C1"];

export interface Row {
  id: string;
  heavy: number;
  beads: number;
  made: number;
  /** same groups of atoms, up to the symmetry of the molecule */
  sameMapping: boolean;
  /** the same, when the log-linear weights choose the mapping */
  byWeights: boolean;
  foundBeads: number;
  bonds: number;
  bondsRight: number;
  /** for each published bead: published type, type given to the same atoms, its part, how like it the most similar bead learned from is, and what the votes, the network and the trees say alone */
  types: { published: string; given: string; part: number; similarity: number; votes: string; network: string; trees: string }[];
  /** probability given to each predicted bead and whether it is a published one */
  probability: { p: number; right: boolean }[];
  /** beads with the published atoms and the published type */
  bothRight: number;
  /** false for a molecule of a data set that the mapping model does not learn from: only its types count in the table */
  mapped?: boolean;
}

function judge(id: string, m: { chem: LibraryMolecule["chem"] }, official: Tile[], types: string[], made: Tile[], probability: number[], simpler: Tile[], engine: Engine, skip?: (molecule: number) => boolean): Row {
  const c = m.chem;
  const same = sameMapping(c, official, made);
  const pairs = (ts: Tile[]) => new Set(ts.flatMap((t) => t.atoms.flatMap((a) => t.atoms.map((b) => `${a}-${b}`))));
  const a = pairs(official);
  const b = pairs(made);
  const charge = beadCharges(c, official);
  const typed = official.map((t, k) => {
    const all = typeTile(c, t, charge[k], engine, skip);
    const [v] = all;
    const best = (of: (x: (typeof all)[number]) => number | undefined) => all.reduce((a, b) => ((of(b) ?? 0) > (of(a) ?? 0) ? b : a)).type;
    return { published: types[k], given: v.type, part: v.part, similarity: Math.max(0, ...all.map((x) => x.beads[0]?.[1] ?? 0)), votes: best((x) => x.bySimilar ?? x.part), network: best((x) => x.byNetwork), trees: best((x) => x.byTrees) };
  });
  // a published bead counts as found with its type when a predicted bead has the same atoms (up to symmetry) and that type
  const madeCharge = beadCharges(c, made);
  const madeTypes = made.map((t, k) => typeTile(c, t, madeCharge[k], engine, skip)[0].type);
  const partner = pairTiles(c, official, made, (k, j) => madeTypes[j] === types[k]);
  const found = new Set(partner.filter((j) => j >= 0));
  return {
    id,
    heavy: c.atoms.length,
    beads: official.length,
    made: made.length,
    sameMapping: same,
    byWeights: sameMapping(c, official, simpler),
    foundBeads: same ? official.length : found.size,
    bonds: c.bonds.length,
    bondsRight: same ? c.bonds.length : c.bonds.filter(([i, j]) => a.has(`${i}-${j}`) === b.has(`${i}-${j}`)).length,
    types: typed,
    probability: made.map((_, i) => ({ p: probability[i], right: same || found.has(i) })),
    bothRight: partner.filter((j, k) => j >= 0 && madeTypes[j] === types[k]).length,
  };
}

/** A row without the bead types, for a data set that is not ours to hand on: only how many beads came out right. */
export function counted({ id, heavy, beads, made, sameMapping, byWeights, foundBeads, bothRight, types }: Row) {
  return { id, heavy, beads, made, sameMapping, byWeights, foundBeads, bothRight, typesRight: types.filter((t) => t.given === t.published).length };
}

export function summary(rows: readonly Row[]) {
  const sum = (f: (r: Row) => number) => rows.reduce((t, r) => t + (r.mapped === false ? 0 : f(r)), 0);
  const types = rows.flatMap((r) => r.types);
  const pct = (n: number, of: number) => (of ? Math.round((1000 * n) / of) / 10 : NaN);
  const step = types.map((t) => LADDER.indexOf(splitType(t.published).family + splitType(t.published).level) - LADDER.indexOf(splitType(t.given).family + splitType(t.given).level)).filter((_, i) => /^[ST]?[PNC]\d/.test(types[i].published) && /^[ST]?[PNC]\d/.test(types[i].given));
  const at = (test: (t: Row["types"][number]) => boolean) => pct(types.filter(test).length, types.length);
  // a bead whose atoms and surroundings are those of a bead learned from has the similarity 1
  const fresh = types.filter((t) => t.similarity < 0.9999);
  const cut = rows.filter((r) => r.mapped !== false);
  const several = cut.filter((r) => r.beads > 1);
  const cutBeads = cut.reduce((t, r) => t + r.beads, 0);
  return {
    molecules: rows.length,
    beads: types.length,
    "same mapping, % of molecules": pct(cut.filter((r) => r.sameMapping).length, cut.length),
    "the same, by the log-linear weights alone, %": pct(cut.filter((r) => r.byWeights).length, cut.length),
    "molecules asked for their mapping": cut.length,
    "molecules of more than one bead": several.length,
    "same mapping, % of molecules of more than one bead": pct(several.filter((r) => r.sameMapping).length, several.length),
    "published beads found, %": pct(sum((r) => r.foundBeads), cutBeads),
    "predicted beads that are published ones, %": pct(sum((r) => r.foundBeads), sum((r) => r.made)),
    "bonds kept or cut as published, %": pct(sum((r) => r.bondsRight), sum((r) => r.bonds)),
    "same type for the published atoms, %": at((t) => t.given === t.published),
    "the same, by the votes alone, %": at((t) => t.votes === t.published),
    "the same, by the network alone, %": at((t) => t.network === t.published),
    "the same, by the trees alone, %": at((t) => t.trees === t.published),
    "beads unlike every bead learned from": fresh.length,
    "same type for those, %": pct(fresh.filter((t) => t.given === t.published).length, fresh.length),
    "network and trees agree, % of beads": at((t) => t.trees === t.network),
    "same type where they agree, %": pct(types.filter((t) => t.trees === t.network && t.given === t.published).length, types.filter((t) => t.trees === t.network).length),
    "same type where they do not, %": pct(types.filter((t) => t.trees !== t.network && t.given === t.published).length, types.filter((t) => t.trees !== t.network).length),
    "same family and level, %": at((t) => splitType(t.given).family === splitType(t.published).family && splitType(t.given).level === splitType(t.published).level),
    "same size, %": at((t) => splitType(t.given).size === splitType(t.published).size),
    "P, N, C types at most one level apart, %": pct(step.filter((d) => Math.abs(d) <= 1).length, step.length),
    "P, N, C types, mean distance in levels": Math.round((100 * step.reduce((t, d) => t + Math.abs(d), 0)) / step.length) / 100,
    "atoms and type both right, % of beads": pct(sum((r) => r.bothRight), cutBeads),
  };
}

function crossValidate(kind: "random" | "similar", nets: string): Row[] {
  const lib = library();
  const entries = entriesOf(lib);
  const counts = new TileCounts();
  for (const e of entries) if (e.teaches) counts.add(e.s);
  const fold = folds(kind === "random" ? entries.map((_, i) => i) : clusters(entries));
  const rows: Row[] = [];
  for (let k = 0; k < FOLDS; k++) {
    const test = entries.map((_, i) => i).filter((i) => fold[i] === k);
    for (const i of test) if (entries[i].teaches) counts.add(entries[i].s, -1);
    const weights = fit(entries.filter((e, i) => fold[i] !== k && e.trainable && e.teaches).map((e) => prepare(e, counts))).x;
    const mapnet = readMapNet(JSON.parse(readFileSync(`${nets}/${kind}-${k}-map.json`, "utf8")) as MapNetFile);
    const net = readTypeNet(JSON.parse(readFileSync(`${nets}/${kind}-${k}.json`, "utf8")) as TypeNetFile);
    const trees = readTypeTrees(JSON.parse(readFileSync(`${nets}/${kind}-${k}-trees.json`, "utf8")) as TypeTreesFile);
    // the beads that vote are counted without the test molecules, so that how often a bead occurs in those is not known either
    const engine: Engine = { molecules: lib, counts, mapnet, weights, typed: typedBeads(lib.filter((_, i) => fold[i] !== k)), net, trees };
    for (const i of test) {
      const e = entries[i];
      if (!e.trainable) continue;
      const problem = mappingProblem(e.s.chem, counts, e.s.tiles, e.s.keys);
      const r = solveScored(problem, tileScores(mapnet, problem));
      const types = lib[i].beads.filter((b) => b.atoms.length).map((b) => b.type);
      rows.push({ ...judge(e.s.id, lib[i], e.official, types, r.tiles, r.probability, solve(problem, weights).tiles, engine), mapped: e.teaches });
    }
    for (const i of test) if (entries[i].teaches) counts.add(entries[i].s, 1);
  }
  return rows;
}

function external(file: string): Row[] {
  const lib = library();
  const engine = createEngine(lib);
  const raw = JSON.parse(readFileSync(file, "utf8")) as { id: string; name: string; atoms: [string, number][]; bonds: [number, number][]; beads: [string, number[]][] }[];
  const rows: Row[] = [];
  const known: string[] = [];
  const differs: string[] = [];
  const odd: string[] = [];
  const seen: LibraryMolecule[] = [];
  let twice = 0;
  for (const x of raw) {
    const chem = perceive({ atoms: x.atoms.map(([el, nH]) => ({ el, nH })), bonds: x.bonds });
    const m = { ...lib[0], id: x.name, name: x.name, chem, beads: x.beads.map(([type, atoms]) => ({ type, atoms, w0: [], h0: [], centreOf: [] })) } as LibraryMolecule;
    const official = publishedTiles(m);
    const types = m.beads.filter((b) => b.atoms.length).map((b) => b.type);
    const [match] = findPublished(chem, lib);
    if (match?.sameHydrogens) {
      const ours = publishedTiles(match.molecule);
      const theirs = official.map((t) => ({ atoms: t.atoms.map((a) => match.map[a]).sort((p, q) => p - q), shared: t.shared.map((a) => match.map[a]) }));
      known.push(x.name);
      if (!sameMapping(match.molecule.chem, ours, theirs)) differs.push(`${match.molecule.src}:${match.molecule.id}`);
      continue;
    }
    if (findPublished(chem, seen)[0]?.sameHydrogens) {
      twice++;
      continue;
    }
    seen.push(m);
    if (chem.atoms.length < 2 || official.some((t) => !t.atoms.length)) {
      odd.push(x.name);
      continue;
    }
    const r = autoMap(chem, engine, { predict: true });
    const made = r.beads.filter((b) => b.atoms.length);
    rows.push(judge(x.name, m, official, types, made, made.map((b) => b.mappingProbability), solve(mappingProblem(chem, engine.counts), engine.weights).tiles, engine));
  }
  console.log(`${raw.length} molecules: ${known.length} are in the library (mapping differs for ${differs.length}: ${differs.join(" ")}), ${twice} listed twice, ${odd.length} with one heavy atom or an empty bead, ${rows.length} new`);
  return rows;
}

const args = process.argv.slice(2).filter((a) => a !== "--");
const kind = args[0];
if (kind === "random" || kind === "similar" || kind === "external") {
  const t0 = performance.now();
  if (!args[1]) throw new Error(kind === "external" ? "say which file holds the molecules" : "say which folder holds the networks of the folds");
  const rows = kind === "external" ? external(args[1]) : crossValidate(kind, args[1]);
  const s = summary(rows);
  console.log(`${kind}${kind === "similar" ? ` (Tanimoto >= ${SIMILAR} kept together)` : ""}`);
  for (const [k, v] of Object.entries(s)) console.log(`  ${String(v).padStart(7)}  ${k}`);
  writeFileSync(new URL(`../validation/benchmark-${kind}.json`, import.meta.url), `${JSON.stringify({ kind, summary: s, rows: kind === "external" ? rows.map(counted) : rows }, (_, v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v))}\n`);
  console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
