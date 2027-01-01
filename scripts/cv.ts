/** Pieces shared by train_mapping.ts and benchmark.ts: usable molecules, the fit of the weights, clusters and folds. */
import { isomorphism } from "../src/lib/graph";
import { marginals } from "../src/lib/lattice";
import type { LibraryMolecule } from "../src/lib/library";
import { FEATURES, mappingProblem, publishedTiles, sampleOf, scores, teachesMapping, type Problem, type Sample, type TileCounts } from "../src/lib/mapping";
import { lbfgs } from "../src/lib/optimize";
import { tileId, type Tile } from "../src/lib/tiles";

export const L2 = Number(process.env.L2 ?? 0.05);
export const SIMILAR = 0.6;
export const FOLDS = 10;

export interface Entry {
  s: Sample;
  official: Tile[];
  /** the published mapping gives every atom weight one with connected beads */
  trainable: boolean;
  /** its data set teaches the mapping model (src/lib/mapping.ts) */
  teaches: boolean;
}

export function entriesOf(molecules: readonly LibraryMolecule[]): Entry[] {
  return molecules.map((m) => {
    const official = publishedTiles(m);
    const s = sampleOf(m);
    const load = new Array<number>(m.chem.atoms.length).fill(0);
    for (const t of official) for (const a of t.atoms) load[a] += t.shared.includes(a) ? 1 : 2;
    const ids = new Set(s.tiles.map(tileId));
    return { s, official, trainable: load.every((x) => x === 2) && official.every((t) => ids.has(tileId(t))), teaches: teachesMapping(m) };
  });
}

interface Fit {
  problem: Problem;
  target: number[];
}

/** Features of a molecule with counts that do not include the molecule itself. */
export function prepare(e: Entry, counts: TileCounts): Fit {
  counts.add(e.s, -1);
  const problem = mappingProblem(e.s.chem, counts, e.s.tiles, e.s.keys);
  counts.add(e.s, 1);
  const ids = new Map(problem.tiles.map((t, i) => [tileId(t), i]));
  return { problem, target: e.official.map((t) => ids.get(tileId(t)) ?? -1) };
}

/** Weights that make the published covers most probable (penalised log-likelihood). */
export function fit(data: Fit[], start?: ArrayLike<number>) {
  const usable = data.filter((d) => d.target.every((i) => i >= 0));
  return lbfgs(
    (w) => {
      let value = 0;
      const gradient = new Float64Array(w.length);
      for (const { problem, target } of usable) {
        const s = scores(problem.rows, w);
        const { logZ, p } = marginals(problem.lattice, s);
        value += logZ;
        for (const i of target) {
          value -= s[i];
          for (const [k, v] of problem.rows[i]) gradient[k] -= v;
        }
        for (let i = 0; i < p.length; i++) if (p[i] > 1e-12) for (const [k, v] of problem.rows[i]) gradient[k] += p[i] * v;
      }
      for (let k = 0; k < w.length; k++) {
        value += (L2 * w[k] * w[k] * usable.length) / 100;
        gradient[k] += (2 * L2 * w[k] * usable.length) / 100;
      }
      return { value, gradient };
    },
    start ?? new Float64Array(FEATURES.length),
    { iterations: 60, tolerance: 1e-4 },
  );
}

/** The same atoms and bonds, whatever the hydrogens: one molecule in two charge states, or two stereoisomers. */
export function sameSkeleton(a: Entry, b: Entry): boolean {
  const [x, y] = [a.s.chem, b.s.chem];
  if (x.atoms.length !== y.atoms.length || x.bonds.length !== y.bonds.length) return false;
  const labels = (c: typeof x) => c.atoms.map((t, i) => `${t.el}${c.nbr[i].length}`);
  const [p, q] = [labels(x), labels(y)];
  return [...p].sort().join() === [...q].sort().join() && isomorphism(p, x.nbr, q, y.nbr) !== null;
}

/** Single linkage clusters by the overlap of the fragments of up to four atoms; molecules with one skeleton are always together. */
export function clusters(entries: readonly Entry[]): number[] {
  const sets = entries.map((e) => new Set(e.s.tiles.flatMap((t, i) => (t.atoms.length <= 4 && !t.shared.length ? [e.s.keys[i].frag] : []))));
  const parent = entries.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < sets.length; i++)
    for (let j = 0; j < i; j++) {
      let both = 0;
      for (const k of sets[i]) if (sets[j].has(k)) both++;
      if (both / (sets[i].size + sets[j].size - both) >= SIMILAR || sameSkeleton(entries[i], entries[j])) parent[root(i)] = root(j);
    }
  return entries.map((_, i) => root(i));
}

/** Ten folds of about equal size; members of a group stay together. */
export function folds(groups: number[]): number[] {
  const members = new Map<number, number[]>();
  groups.forEach((g, i) => members.set(g, [...(members.get(g) ?? []), i]));
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const list = [...members.values()].map((m) => ({ m, r: random() })).sort((a, b) => b.m.length - a.m.length || a.r - b.r);
  const size = new Array<number>(FOLDS).fill(0);
  const fold = new Array<number>(groups.length);
  for (const { m } of list) {
    const k = size.indexOf(Math.min(...size));
    for (const i of m) fold[i] = k;
    size[k] += m.length;
  }
  return fold;
}
