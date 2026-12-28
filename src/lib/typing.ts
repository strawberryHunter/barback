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
  /** the bead that stands for all with this profile: the one in the smallest molecule, as a number in the list */
  twin: number;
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

/** Equal for beads with the same atoms and the same atoms up to three bonds away. */
export const profileKey = (p: BeadProfile) => [p.own[0], ...p.shells].map((m) => [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}:${v}`).join(",")).join("|");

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
      out.push({ type: b.type, molecule, atoms: b.atoms, profile: beadProfile(m.chem, tile, labels), share: 1, twin: out.length });
    }
  });
  const same = new Map<string, number[]>();
  out.forEach((b, i) => {
    const key = profileKey(b.profile);
    const list = same.get(key);
    if (list) list.push(i);
    else same.set(key, [i]);
  });
  const heavy = (i: number) => molecules[out[i].molecule].chem.atoms.length;
  for (const list of same.values()) for (const i of list) out[i].share = 1 / list.length;
  // beads that look the same can still have different types; one stands only for those of its own type
  for (const list of same.values()) for (const i of list) out[i].twin = list.filter((k) => out[k].type === out[i].type).reduce((best, k) => (heavy(k) < heavy(best) ? k : best));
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

/** One of the six label counts of all published beads, packed so that a bead is compared with every one of them at once. */
interface Packed {
  ids: Map<string, number>;
  /** the labels of bead i are start[i] up to start[i + 1] */
  start: Int32Array;
  label: Int32Array;
  weight: Float64Array;
  total: Float64Array;
}

const partsOf = (p: BeadProfile) => [...p.own, ...p.shells];
const packs = new WeakMap<readonly TypedBead[], Packed[]>();

function packed(beads: readonly TypedBead[]): Packed[] {
  const known = packs.get(beads);
  if (known) return known;
  const all = [0, 1, 2, 3, 4, 5].map((k) => {
    const ids = new Map<string, number>();
    const start = new Int32Array(beads.length + 1);
    const label: number[] = [];
    const weight: number[] = [];
    const total = new Float64Array(beads.length);
    beads.forEach((b, i) => {
      for (const [text, w] of partsOf(b.profile)[k]) {
        if (!ids.has(text)) ids.set(text, ids.size);
        label.push(ids.get(text)!);
        weight.push(w);
        total[i] += w;
      }
      start[i + 1] = label.length;
    });
    return { ids, start, label: Int32Array.from(label), weight: Float64Array.from(weight), total };
  });
  packs.set(beads, all);
  return all;
}

/** `similarity` of one bead with each of a list, about thirty times faster than one by one. */
export function similarities(query: BeadProfile, beads: readonly TypedBead[], s: TypingSettings = TYPING): Float64Array {
  const share = packed(beads).map((part, k) => {
    const mine = new Float64Array(part.ids.size);
    let total = 0;
    for (const [text, w] of partsOf(query)[k]) {
      total += w;
      const id = part.ids.get(text);
      if (id !== undefined) mine[id] = w;
    }
    const out = new Float64Array(beads.length);
    for (let i = 0; i < beads.length; i++) {
      let low = 0;
      for (let e = part.start[i]; e < part.start[i + 1]; e++) low += Math.min(part.weight[e], mine[part.label[e]]);
      // the larger of two numbers is their sum less the smaller one
      const high = total + part.total[i] - low;
      out[i] = high === 0 ? 1 : low / high;
    }
    return out;
  });
  return Float64Array.from(beads, (b, i) => {
    let t = 0;
    for (let k = 0; k < 3; k++) t += s.own[k] * share[k][i] + s.shells[k] * share[k + 3][i];
    return t - s.charge * Math.abs(query.charge - b.profile.charge);
  });
}

export interface Vote {
  type: string;
  /** part of all votes; with the network asked as well, the mean of its answer and that of the similar beads, or its answer alone */
  part: number;
  /** the two answers by themselves, when both were asked */
  bySimilar?: number;
  byNetwork?: number;
  /** false when both were asked and the similar beads were too unlike the bead to count */
  votesCount?: boolean;
  /** published beads of this type, the most similar first: [index in the list of typed beads, similarity] */
  beads: [number, number][];
}

/** Types in the order of their votes. `skip` leaves out published molecules (used in the tests of the method). */
export function voteTypes(query: BeadProfile, beads: readonly TypedBead[], settings: TypingSettings = TYPING, skip?: (molecule: number) => boolean): Vote[] {
  const by = new Map<string, { sum: number; beads: [number, number][] }>();
  let top = -Infinity;
  const all = similarities(query, beads, settings);
  const sims = beads.map((b, i) => {
    if (skip?.(b.molecule)) return NaN;
    if (all[i] > top) top = all[i];
    return all[i];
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

/** Levels of each family, and the letters that say how it bonds to hydrogen or to electrons. */
const FAMILIES: [family: string, levels: number, bonding: string[]][] = [
  ["P", 6, ["", "d", "a"]],
  ["N", 6, ["", "d", "a"]],
  ["C", 6, ["", "v", "e"]],
  ["X", 4, ["", "v", "e"]],
];

/** All bead types of martini_v3.0.0.itp of one size, without water: "R" gives P6 to X1er, Q5 to Q1n and D. */
export function beadTypes(size: string): string[] {
  if (!["R", "S", "T"].includes(size)) throw new Error(`a Martini 3 bead is of size R, S or T, not "${size}"`);
  const out: string[] = [];
  for (const [family, levels, bonding] of FAMILIES)
    for (let level = levels; level >= 1; level--) for (const b of bonding) for (const last of ["", "q", "h", "r"]) out.push(`${family}${level}${b}${last}`);
  for (let level = 5; level >= 1; level--) for (const last of ["", "p", "n"]) out.push(`Q${level}${last}`);
  out.push("D");
  return size === "R" ? out : out.map((x) => `${size}${x}`);
}
