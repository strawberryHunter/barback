/**
 * Finds the mapping of a molecule: which heavy atoms form each bead.
 *
 * Every way to cover the molecule with tiles has a score, the sum of the scores of its tiles. The features of a tile are
 * how often the published models use the same fragment as a bead, and the size, ring state, cut bonds and symmetry of the
 * tile. The network of mapnet.ts turns them and the atoms around the tile into its score; weights times features
 * (scripts/train_mapping.ts) are the simpler model it is compared with. Both are fitted so that the published mappings
 * are as probable as possible among all covers, a conditional random field. Covers that the symmetry of the molecule turns into each other
 * are one mapping. The result is the most probable mapping, and each of its beads comes with the probability that a
 * cover drawn from the model has it.
 */
import { sameMapping } from "./compare";
import { bestPaths, buildLattice, marginals, type Lattice } from "./lattice";
import type { LibraryMolecule } from "./library";
import type { Chem } from "./perceive";
import { allTiles, atomLabels, TileMaker, tileId, type Tile, type TileKeys } from "./tiles";

type Count = [seen: number, used: number];

export interface Sample {
  id: string;
  chem: Chem;
  tiles: Tile[];
  keys: TileKeys[];
  /** 1 where the published mapping has this tile */
  used: Uint8Array;
}

/**
 * Whether the mapping model learns from a published molecule. The steroids leave atoms out of their beads and the
 * amino acids all have the one backbone bead of a protein: with them in, fewer of the other molecules get their
 * published mapping, in all three tests (scripts/benchmark.ts). Bead types are learned from every data set.
 */
export const teachesMapping = (m: Pick<LibraryMolecule, "src">): boolean => m.src !== "ste" && m.src !== "aa";

/** The published mapping of a library molecule as tiles; beads without atoms are left out. */
export function publishedTiles(m: LibraryMolecule): Tile[] {
  const count = new Array<number>(m.chem.atoms.length).fill(0);
  for (const b of m.beads) for (const a of b.atoms) count[a]++;
  return m.beads
    .filter((b) => b.atoms.length)
    .map((b) => ({ atoms: [...b.atoms].sort((x, y) => x - y), shared: b.atoms.filter((a) => count[a] > 1).sort((x, y) => x - y) }));
}

export function sampleOf(m: LibraryMolecule): Sample {
  const maker = new TileMaker(m.chem);
  const ids = new Set(publishedTiles(m).map(tileId));
  const tiles = allTiles(m.chem);
  return { id: `${m.src}:${m.id}`, chem: m.chem, tiles, keys: tiles.map((t) => maker.keys(t)), used: Uint8Array.from(tiles, (t) => (ids.has(tileId(t)) ? 1 : 0)) };
}

/** How often each fragment occurs in the published molecules, and how often it is one bead there. */
export class TileCounts {
  readonly wide = new Map<number, Count>();
  readonly env = new Map<number, Count>();
  readonly frag = new Map<number, Count>();
  readonly shape = new Map<string, Count>();

  add(s: Sample, sign: 1 | -1 = 1): void {
    const bump = <K>(map: Map<K, Count>, key: K, used: number) => {
      const c = map.get(key);
      if (c) {
        c[0] += sign;
        c[1] += sign * used;
      } else map.set(key, [sign, sign * used]);
    };
    for (let i = 0; i < s.tiles.length; i++) {
      bump(this.wide, s.keys[i].wide, s.used[i]);
      bump(this.env, s.keys[i].env, s.used[i]);
      bump(this.frag, s.keys[i].frag, s.used[i]);
      bump(this.shape, s.keys[i].shape, s.used[i]);
    }
  }
}

const SIZES = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
const STATES = ["arom", "ring", "chain", "mixed"];

export const FEATURES = [
  "bead",
  "log odds of the fragment with three bonds around it",
  "log odds of the fragment with its neighbours",
  "log odds of the fragment",
  "log odds of the shape",
  "three bonds around it seen",
  "neighbours seen",
  "fragment seen",
  "cuts off one end atom",
  "cuts off two or more end atoms",
  "cuts a double bond",
  "cuts next to a double bond at N, O or S",
  "overlaps an equivalent tile",
  "one shared atom",
  "two shared atoms",
  "two or more N, O, S, P",
  "one ring atom and others",
  "two ring atoms and others",
  ...STATES.flatMap((s) => SIZES.flatMap((n) => [`size ${n} ${s}, carbon`, `size ${n} ${s}, with N, O, S, P or halogen`])),
] as const;
const FIRST_SIZE = FEATURES.length - STATES.length * SIZES.length * 2;

const logit = (p: number) => Math.log(p / (1 - p));

/** Features of all tiles as sparse rows, and a mask of the tiles that are worth trying. */
export function tileFeatures(chem: Chem, tiles: readonly Tile[], keys: readonly TileKeys[], counts: TileCounts): { rows: [number, number][][]; keep: Uint8Array } {
  const labels = atomLabels(chem);
  // Tiles with the same signature are exchanged by the symmetry of the molecule. When two of them overlap, a mapping
  // with one of them cannot keep that symmetry.
  const orbit = new TileMaker(chem, { fine: orbitLabels(chem, labels.fine), coarse: labels.coarse });
  const same = new Map<number, number[]>();
  const signature = tiles.map((t) => orbit.keys(t).frag);
  signature.forEach((s, i) => {
    const list = same.get(s);
    if (list) list.push(i);
    else same.set(s, [i]);
  });
  const overlaps = tiles.map((t, i) => {
    for (const j of same.get(signature[i])!) {
      if (j === i) continue;
      const u = tiles[j];
      if (t.atoms.some((a) => u.atoms.includes(a) && !(t.shared.includes(a) && u.shared.includes(a)))) return true;
    }
    return false;
  });
  const keep = new Uint8Array(tiles.length);
  const rows = tiles.map((t, i) => {
    const zero: Count = [0, 0];
    const w = counts.wide.get(keys[i].wide) ?? zero;
    const e = counts.env.get(keys[i].env) ?? zero;
    const f = counts.frag.get(keys[i].frag) ?? zero;
    const s = counts.shape.get(keys[i].shape) ?? zero;
    const size = t.atoms.length - t.shared.length / 2;
    keep[i] = s[1] > 0 || (size <= 4 && !t.shared.length) ? 1 : 0;
    const ps = (s[1] + 0.05) / (s[0] + 1);
    const pf = (f[1] + ps) / (f[0] + 1);
    const pe = (e[1] + pf) / (e[0] + 1);
    const pw = (w[1] + pe) / (w[0] + 1);
    const [, , state, cutEnd, cutPi, cutPolar, hetero] = keys[i].shape.split("|");
    const row: [number, number][] = [
      [0, 1],
      [1, logit(pw)],
      [2, logit(pe)],
      [3, logit(pf)],
      [4, logit(ps)],
    ];
    if (w[0]) row.push([5, 1]);
    if (e[0]) row.push([6, 1]);
    if (f[0]) row.push([7, 1]);
    if (cutEnd === "1") row.push([8, 1]);
    if (cutEnd === "2") row.push([9, 1]);
    if (cutPi === "1") row.push([10, 1]);
    if (cutPolar === "1") row.push([11, 1]);
    if (overlaps[i]) row.push([12, 1]);
    if (t.shared.length === 1) row.push([13, 1]);
    if (t.shared.length === 2) row.push([14, 1]);
    if (hetero === "2") row.push([15, 1]);
    const ringOwn = t.atoms.filter((a) => chem.ring[a] && !t.shared.includes(a)).length;
    if (state === "mixed" && ringOwn === 1) row.push([16, 1]);
    if (state === "mixed" && ringOwn === 2) row.push([17, 1]);
    row.push([FIRST_SIZE + (STATES.indexOf(state) * SIZES.length + SIZES.indexOf(Math.min(size, 5))) * 2 + (hetero === "0" ? 0 : 1), 1]);
    return row;
  });
  return { rows, keep };
}

/** Atom labels refined over the whole molecule: equal labels = atoms the symmetry exchanges. */
function orbitLabels(chem: Chem, fine: readonly string[]): string[] {
  let colour = [...fine];
  for (let r = 0; r < chem.atoms.length; r++) {
    const text = colour.map((l, i) => `${l}(${chem.nbr[i].map((j) => colour[j]).sort().join(",")})`);
    const order = new Map([...new Set(text)].sort().map((t, i) => [t, i]));
    const next = text.map((t) => `#${order.get(t)}`);
    const done = new Set(next).size === new Set(colour).size;
    colour = next;
    if (done) break;
  }
  return colour;
}

export interface Problem {
  chem: Chem;
  tiles: Tile[];
  rows: [number, number][][];
  lattice: Lattice;
}

/** Tiles, features and all covers of one molecule. Throws when it cannot be covered. */
export function mappingProblem(chem: Chem, counts: TileCounts, tiles = allTiles(chem), keys?: readonly TileKeys[]): Problem {
  const maker = new TileMaker(chem);
  const k = keys ?? tiles.map((t) => maker.keys(t));
  const { rows, keep } = tileFeatures(chem, tiles, k, counts);
  const used = [...keep.keys()].filter((i) => keep[i]);
  const kept = used.map((i) => tiles[i]);
  const lattice = buildLattice(chem, kept);
  if (!lattice) throw new Error("no set of beads covers this molecule");
  return { chem, tiles: kept, rows: used.map((i) => rows[i]), lattice };
}

export const scores = (rows: readonly (readonly [number, number][])[], weights: ArrayLike<number>) => Float64Array.from(rows, (r) => r.reduce((t, [k, v]) => t + weights[k] * v, 0));

/** The most probable mapping, its probability with its mirror images, and the probability of each bead. */
export function solve(p: Problem, weights: ArrayLike<number>): { tiles: Tile[]; probability: number[]; coverProbability: number; covers: number } {
  return solveScored(p, scores(p.rows, weights));
}

/** The same with a score for every tile of the problem. */
export function solveScored(p: Problem, score: Float64Array): ReturnType<typeof solve> {
  const [best] = rankScored(p.chem, p, score, 1);
  const { p: prob } = marginals(p.lattice, score);
  const at = new Map(p.tiles.map((t, i) => [t, i]));
  // with every tile equally likely the sum over the lattice counts the mappings the molecule allows
  const { logZ: logCount } = marginals(p.lattice, new Float64Array(p.rows.length));
  return {
    tiles: best.tiles,
    probability: best.tiles.map((t) => Math.min(1, prob[at.get(t)!])),
    coverProbability: best.probability,
    covers: Math.exp(logCount),
  };
}

export interface RankedMapping {
  tiles: Tile[];
  /** probability of this mapping among all the molecule allows, with its mirror images */
  probability: number;
}

/** No more covers than this are listed while looking for different mappings. */
const MAX_LISTED = 4096;

/**
 * The most probable mappings, the best first. Two mappings that the symmetry of the molecule turns into each other are
 * the same model, so they are listed once with their probabilities added: benzene has two ways to be cut into three
 * pairs of carbons, and they are one mapping.
 */
export function rankMappings(chem: Chem, p: Problem, weights: ArrayLike<number>, wanted: number): RankedMapping[] {
  return rankScored(chem, p, scores(p.rows, weights), wanted);
}

/** The same with a score for every tile of the problem. */
export function rankScored(chem: Chem, p: Problem, s: Float64Array, wanted: number): RankedMapping[] {
  const { logZ } = marginals(p.lattice, s);
  const maker = new TileMaker(chem);
  const key = p.tiles.map((t) => maker.keys(t).wide);
  for (let k = Math.max(32, 4 * wanted); ; k *= 4) {
    const paths = bestPaths(p.lattice, s, k);
    const kinds: { signature: string; tiles: Tile[]; last: number; probability: number }[] = [];
    for (const path of paths) {
      const tiles = path.tiles.map((i) => p.tiles[i]);
      const signature = path.tiles.map((i) => key[i]).sort((a, b) => a - b).join();
      const same = kinds.find((x) => x.signature === signature && sameMapping(chem, x.tiles, tiles));
      const probability = Math.exp(path.score - logZ);
      if (same) {
        same.probability += probability;
        same.last = path.score;
      } else kinds.push({ signature, tiles, last: path.score, probability });
    }
    kinds.sort((a, b) => b.probability - a.probability);
    // the images of one mapping score the same, so a mapping that scores like the last one listed may have more of them
    const end = paths[paths.length - 1].score;
    const first = kinds.slice(0, wanted);
    if (paths.length < k || k >= MAX_LISTED || (first.length === wanted && first.every((x) => x.last > end + 1e-9))) return first.map(({ tiles, probability }) => ({ tiles, probability: Math.min(1, probability) }));
  }
}
