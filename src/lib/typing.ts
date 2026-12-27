/**
 * Bead types by example. A bead gets the type of the published beads it looks most like: every published bead votes
 * for its own type with a weight that falls off quickly with the difference in chemistry, first of the bead itself and
 * then of the atoms one, two and three bonds away from it.
 */
import type { LibraryMolecule } from "./library";
import type { Chem } from "./perceive";
import { atomLabels, type Tile } from "./tiles";

export interface BeadProfile {
  /** weight of each atom label inside the bead (a shared atom has 1/2), at three levels of detail */
  own: [Map<string, number>, Map<string, number>, Map<string, number>];
  /** labels of the atoms one, two and three bonds away */
  shells: Map<string, number>[];
  /** formal charge of the bead (e) */
  charge: number;
  /** heavy atoms, shared ones as 1/2 */
  size: number;
}

export interface TypedBead {
  type: string;
  molecule: number;
  atoms: number[];
  profile: BeadProfile;
  /** 1 / number of published beads with exactly this profile, so that a series of nucleotides counts once */
  share: number;
}

export function beadProfile(c: Chem, tile: Tile, labels = atomLabels(c)): BeadProfile {
  const own: BeadProfile["own"] = [new Map(), new Map(), new Map()];
  const add = (m: Map<string, number>, k: string, w: number) => m.set(k, (m.get(k) ?? 0) + w);
  let charge = 0;
  for (const a of tile.atoms) {
    const w = tile.shared.includes(a) ? 0.5 : 1;
    add(own[0], labels.fine[a], w);
    add(own[1], labels.coarse[a], w);
    add(own[2], c.atoms[a].el, w);
    if (w === 1) charge += c.q[a];
  }
  const shells: Map<string, number>[] = [];
  const seen = new Set(tile.atoms);
  let front = tile.atoms;
  for (let r = 0; r < 3; r++) {
    const shell = new Map<string, number>();
    const next: number[] = [];
    for (const a of front)
      for (const b of c.nbr[a])
        if (!seen.has(b)) {
          seen.add(b);
          next.push(b);
          add(shell, labels.coarse[b], 1);
        }
    shells.push(shell);
    front = next;
  }
  return { own, shells, charge, size: tile.atoms.length - tile.shared.length / 2 };
}

const profileKey = (p: BeadProfile) => [p.own[0], ...p.shells].map((m) => [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}:${v}`).join(",")).join("|");

/** All published beads with atoms. `molecule` is the index in the list given here. */
export function typedBeads(molecules: readonly LibraryMolecule[]): TypedBead[] {
  const out: TypedBead[] = [];
  molecules.forEach((m, molecule) => {
    const labels = atomLabels(m.chem);
    const count = new Array<number>(m.chem.atoms.length).fill(0);
    for (const b of m.beads) for (const a of b.atoms) count[a]++;
    for (const b of m.beads) {
      if (!b.atoms.length) continue;
      const tile = { atoms: b.atoms, shared: b.atoms.filter((a) => count[a] > 1) };
      out.push({ type: b.type, molecule, atoms: b.atoms, profile: beadProfile(m.chem, tile, labels), share: 1 });
    }
  });
  const same = new Map<string, number>();
  const keys = out.map((b) => profileKey(b.profile));
  for (const k of keys) same.set(k, (same.get(k) ?? 0) + 1);
  out.forEach((b, i) => (b.share = 1 / same.get(keys[i])!));
  return out;
}

/** Common part of two label counts: 1 when equal, 0 when nothing is shared. Two empty counts are equal. */
export function overlap(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
  let low = 0;
  let high = 0;
  for (const [k, v] of a) {
    const w = b.get(k) ?? 0;
    low += Math.min(v, w);
    high += Math.max(v, w);
  }
  for (const [k, w] of b) if (!a.has(k)) high += w;
  return high === 0 ? 1 : low / high;
}

export interface TypingSettings {
  /** weights of the three levels of detail inside the bead and of the three shells; they add up to 1 */
  own: [number, number, number];
  shells: [number, number, number];
  /** a bead that is this much less similar has 1/e of the vote */
  width: number;
  /** similarity taken off for each unit of charge that differs */
  charge: number;
}

export const TYPING: TypingSettings = { own: [0.3, 0.2, 0.1], shells: [0.25, 0.1, 0.05], width: 0.03, charge: 0.3 };

/** 1 = same bead in the same surroundings, up to three bonds away. */
export function similarity(a: BeadProfile, b: BeadProfile, s: TypingSettings = TYPING): number {
  let t = 0;
  for (let k = 0; k < 3; k++) t += s.own[k] * overlap(a.own[k], b.own[k]) + s.shells[k] * overlap(a.shells[k], b.shells[k]);
  return t - s.charge * Math.abs(a.charge - b.charge);
}

export interface Vote {
  type: string;
  /** part of all votes */
  part: number;
  /** published beads of this type, the most similar first: [index in the list of typed beads, similarity] */
  beads: [number, number][];
}

/** Types in the order of their votes. `skip` leaves out published molecules (used in the tests of the method). */
export function voteTypes(query: BeadProfile, beads: readonly TypedBead[], settings: TypingSettings = TYPING, skip?: (molecule: number) => boolean): Vote[] {
  const by = new Map<string, { sum: number; beads: [number, number][] }>();
  let top = -Infinity;
  const sims = beads.map((b) => {
    if (skip?.(b.molecule)) return NaN;
    const s = similarity(query, b.profile, settings);
    if (s > top) top = s;
    return s;
  });
  let total = 0;
  sims.forEach((s, i) => {
    if (Number.isNaN(s)) return;
    const w = Math.exp((s - top) / settings.width) * beads[i].share;
    total += w;
    const v = by.get(beads[i].type);
    if (v) {
      v.sum += w;
      v.beads.push([i, s]);
    } else by.set(beads[i].type, { sum: w, beads: [[i, s]] });
  });
  return [...by]
    .map(([type, v]) => ({ type, part: v.sum / total, beads: v.beads.sort((a, b) => b[1] - a[1]) }))
    .sort((a, b) => b.part - a.part);
}

export interface TypeParts {
  /** "R", "S" or "T" */
  size: string;
  /** P, N, C, X, Q, D or W */
  family: string;
  /** 1 to 6, 0 when the type has none (D, W) */
  level: number;
  /** labels such as a, d, h, r, p, n, q */
  labels: string;
}

export function splitType(type: string): TypeParts {
  const m = /^([ST]?)([PNCXQDWU])(\d?)([a-z]*)$/.exec(type);
  if (!m) throw new Error(`"${type}" is not a Martini 3 bead type`);
  return { size: m[1] || "R", family: m[2], level: Number(m[3] || 0), labels: m[4] };
}
