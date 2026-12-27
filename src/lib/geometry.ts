/**
 * Positions of the beads and the simple shape measures. Lengths are Angstrom here and nanometre in the files
 * that GROMACS reads; every function says which it gives back.
 */
import type { Bond } from "./graph";

export interface Mapping {
  /** heavy atoms of each bead, as indices into the heavy-atom list */
  atoms: number[];
  /** the ones it shares with another bead */
  shared: number[];
  /** atoms of the bead that have no weight in its position (published models only) */
  w0?: number[];
  /** atoms whose hydrogens have no weight (published models only) */
  h0?: number[];
  /** for a bead without atoms: the beads whose centre it sits at */
  centreOf?: number[];
}

/**
 * Weight of every atom in the position of a bead, as the published mappings set it: an atom of its own counts
 * two, with its hydrogens; an atom shared with another bead counts one and its hydrogens are left out. The sum
 * over the beads is two for every atom, which is what the .ndx files of the published models hold.
 */
export function beadWeights(bead: Mapping, hydrogens: readonly number[][]): Map<number, number> {
  const w = new Map<number, number>();
  const skip = new Set(bead.w0 ?? []);
  const noH = new Set(bead.h0 ?? []);
  for (const a of bead.atoms) {
    if (skip.has(a)) continue;
    const shared = bead.shared.includes(a);
    w.set(a, (w.get(a) ?? 0) + (shared ? 1 : 2));
    if (!shared && !noH.has(a)) for (const h of hydrogens[a] ?? []) w.set(-h - 1, 2);
  }
  return w;
}

/**
 * Centre of each bead (Angstrom). `heavy` holds the position of every heavy atom, `hydrogenXyz` that of the
 * hydrogens by their own number, as `beadWeights` counts them. A bead without atoms sits at the mean of the
 * beads it marks.
 */
export function beadPositions(
  beads: readonly Mapping[],
  heavy: readonly (readonly number[])[],
  hydrogens: readonly number[][],
  hydrogenXyz: readonly (readonly number[])[],
): [number, number, number][] {
  const out = beads.map((bead): [number, number, number] => {
    const w = beadWeights(bead, hydrogens);
    let total = 0;
    const sum: [number, number, number] = [0, 0, 0];
    for (const [atom, weight] of w) {
      const p = atom >= 0 ? heavy[atom] : hydrogenXyz[-atom - 1];
      if (!p) throw new Error(`no position for ${atom >= 0 ? "atom" : "hydrogen"} ${Math.abs(atom)}`);
      for (let k = 0; k < 3; k++) sum[k] += weight * p[k];
      total += weight;
    }
    if (!total) return [NaN, NaN, NaN];
    return [sum[0] / total, sum[1] / total, sum[2] / total];
  });
  beads.forEach((bead, k) => {
    if (bead.atoms.length || !bead.centreOf?.length) return;
    const list = bead.centreOf;
    out[k] = [0, 1, 2].map((c) => list.reduce((t, i) => t + out[i][c], 0) / list.length) as [number, number, number];
  });
  return out;
}

/** Distance between two points, in the unit they are given in. */
export const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Radius of gyration about the weighted centre; the unit of the positions, weights in any unit. */
export function radiusOfGyration(xyz: readonly (readonly number[])[], weights: readonly number[]): number {
  const total = weights.reduce((t, w) => t + w, 0);
  if (!(total > 0)) throw new Error("the weights of the radius of gyration sum to zero");
  const centre = [0, 1, 2].map((k) => xyz.reduce((t, p, i) => t + weights[i] * p[k], 0) / total);
  const square = xyz.reduce((t, p, i) => t + weights[i] * distance(p, centre) ** 2, 0) / total;
  return Math.sqrt(square);
}

/** Masses (u) of the elements that turn up in these molecules, for a mass-weighted radius of gyration. */
export const ATOM_MASS: Record<string, number> = {
  H: 1.008, B: 10.811, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.99, Mg: 24.305, Si: 28.086, P: 30.974,
  S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Fe: 55.845, Cu: 63.546, Zn: 65.38, Se: 78.971, Br: 79.904, I: 126.904,
};

export function massOf(element: string): number {
  const m = ATOM_MASS[element];
  if (m === undefined) throw new Error(`no mass for element ${element}`);
  return m;
}

/** Which beads are bonded: two beads are, when an atom of one is bonded to an atom of the other, or they share one. */
export function beadBonds(beads: readonly Mapping[], bonds: readonly Bond[]): Bond[] {
  const owner = new Map<number, number[]>();
  beads.forEach((b, k) => {
    for (const a of b.atoms) owner.set(a, [...(owner.get(a) ?? []), k]);
  });
  const out = new Set<string>();
  for (const list of owner.values()) for (const i of list) for (const j of list) if (i < j) out.add(`${i}-${j}`);
  for (const [i, j] of bonds)
    for (const a of owner.get(i) ?? []) for (const b of owner.get(j) ?? []) if (a !== b) out.add(a < b ? `${a}-${b}` : `${b}-${a}`);
  return [...out].map((k) => k.split("-").map(Number) as Bond).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
