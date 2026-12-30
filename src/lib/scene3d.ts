/** What the picture of beads and atoms works out before it draws: who is shown, from where, in which colour. Lengths are nm. */
import { boxDiagonal, type Box } from "./backmap/box";
import type { Scene } from "./backmap/job";

/** nm: half the distance at which two beads of that size rest: regular 0.47, small 0.41, tiny 0.34 nm in Martini 3. A bead nothing is known about is drawn regular. */
export function beadRadius(heavy: number): number {
  if (heavy === 0 || heavy >= 4) return 0.235;
  return heavy === 3 ? 0.205 : 0.17;
}

/** nm: how large an atom is drawn, well inside its real size so the bonds can be seen */
export const atomRadius = (element: number): number => (element === 1 ? 0.032 : 0.052);

/**
 * The matrix that turns the scene, nine numbers by rows: first about the upright axis by `yaw`, then about the level
 * axis by `pitch`, both radians. After the turn x goes right, y goes up and z comes towards the eye.
 */
export function turned(yaw: number, pitch: number): number[] {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  return [cy, 0, sy, sp * sy, cp, -sp * cy, -cp * sy, sp, cp * cy];
}

/** Slow at both ends, from 0 to 1. */
export const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

export interface Shown {
  beads: Uint32Array;
  atoms: Uint32Array;
  /** one molecule in this many is shown; 1 when all of them are */
  every: number;
}

/**
 * Which beads and atoms are drawn. `only` shows one molecule alone; without it water is shown when `water` says so,
 * and when there are more points than `budget` only one molecule in so many is drawn, so a large system still turns.
 */
export function shown({ beads, atoms }: Scene, { water, only, budget }: { water: boolean; only: number | null; budget: number }): Shown {
  if (!(budget > 0)) throw new Error(`the picture needs room for at least one point, not ${budget}`);
  const count = beads.positions.length / 3;
  const wanted = (bead: number) => (only === null ? water || !beads.water[bead] : beads.molecule[bead] === only);
  let total = 0;
  for (let b = 0; b < count; b++) if (wanted(b)) total++;
  if (atoms) for (let a = 0; a < atoms.bead.length; a++) if (wanted(atoms.bead[a])) total++;
  const every = only !== null || total <= budget ? 1 : Math.ceil(total / budget);
  // a bead that belongs to no molecule stands for itself
  const kept = (bead: number) => wanted(bead) && (every === 1 || (beads.molecule[bead] < 0 ? bead : beads.molecule[bead]) % every === 0);
  const pickedBeads: number[] = [];
  for (let b = 0; b < count; b++) if (kept(b)) pickedBeads.push(b);
  const pickedAtoms: number[] = [];
  if (atoms) for (let a = 0; a < atoms.bead.length; a++) if (kept(atoms.bead[a])) pickedAtoms.push(a);
  return { beads: Uint32Array.from(pickedBeads), atoms: Uint32Array.from(pickedAtoms), every };
}

/** The molecules that are not water, in the order of the structure: the ones worth a close look. */
export function moleculesOf({ beads }: Scene): number[] {
  const seen = new Set<number>();
  for (let b = 0; b < beads.molecule.length; b++) if (beads.molecule[b] >= 0 && !beads.water[b]) seen.add(beads.molecule[b]);
  return [...seen];
}

/** The middle of some points and how far the farthest of them is from it, nm. */
export function span(positions: Float32Array, which: Uint32Array): { middle: [number, number, number]; reach: number } {
  if (!which.length) return { middle: [0, 0, 0], reach: 1 };
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const i of which)
    for (let axis = 0; axis < 3; axis++) {
      const v = positions[3 * i + axis];
      if (!Number.isFinite(v)) throw new Error(`point ${i} has no position: ${v}`);
      if (v < low[axis]) low[axis] = v;
      if (v > high[axis]) high[axis] = v;
    }
  const middle: [number, number, number] = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
  let reach = 0;
  for (const i of which) reach = Math.max(reach, Math.hypot(positions[3 * i] - middle[0], positions[3 * i + 1] - middle[1], positions[3 * i + 2] - middle[2]));
  return { middle, reach: Math.max(reach, 0.25) };
}

/**
 * Whether the box is worth drawing. When what is shown is small against it (one molecule in a box of 6 nm), its
 * edges would only run off the picture. `reach` is from the middle of what is shown to its edge; all lengths in nm.
 */
export const boxFits = (box: Box, reach: number): boolean => boxDiagonal(box) / 2 <= 2.5 * reach;

/** The bonds whose two ends are both shown, as pairs. */
export function bondsAmong(bonds: Uint32Array, which: Uint32Array, count: number): Uint32Array {
  const isShown = new Uint8Array(count);
  for (const i of which) isShown[i] = 1;
  const kept: number[] = [];
  for (let k = 0; k + 1 < bonds.length; k += 2) if (isShown[bonds[k]] && isShown[bonds[k + 1]]) kept.push(bonds[k], bonds[k + 1]);
  return Uint32Array.from(kept);
}

const COLOURS: Record<number, [light: string, dark: string]> = {
  1: ["#cfd5cb", "#eef1ea"],
  6: ["#6f7a6b", "#9ba796"],
  7: ["#2f6fd0", "#5f96ea"],
  8: ["#d2412f", "#ec6a58"],
  9: ["#2aa06c", "#4cc08c"],
  11: ["#8a63c9", "#a888e0"],
  12: ["#3f9c8f", "#62bcae"],
  14: ["#b08d57", "#cfae7c"],
  15: ["#d07a22", "#ea9a48"],
  16: ["#c9a21a", "#e2bf45"],
  17: ["#2c9a55", "#52ba78"],
  19: ["#8a63c9", "#a888e0"],
  20: ["#3f9c8f", "#62bcae"],
  35: ["#9a5b2d", "#bd7f52"],
  53: ["#7b48b5", "#9c70d2"],
};
const NO_COLOUR: [string, string] = ["#8a8f86", "#a4aa9f"];

/** The colour of an element by its atomic number; anything else is grey. */
export const elementColour = (element: number, dark: boolean): string => (COLOURS[element] ?? NO_COLOUR)[dark ? 1 : 0];

const MOLECULES: [light: string, dark: string][] = [
  ["#7c9440", "#a3bd62"],
  ["#3d8c84", "#5fb3aa"],
  ["#c2922f", "#deb155"],
  ["#8672b4", "#a898d6"],
  ["#a9764d", "#c99872"],
  ["#5e8ea8", "#82b0ca"],
  ["#b3668f", "#d38bb1"],
  ["#4e9a68", "#72bd8c"],
  ["#9a8f5b", "#bcb27e"],
  ["#6d7f9c", "#93a4c0"],
];

/** A colour for a whole molecule, so that the chains of a melt can be told apart; molecules far apart in the file may share one. */
export const moleculeColour = (molecule: number, dark: boolean): string => MOLECULES[((molecule % MOLECULES.length) + MOLECULES.length) % MOLECULES.length][dark ? 1 : 0];

/** Water beads have a colour of their own, so a box of water does not look like oxygen. */
export const waterColour = (dark: boolean): string => (dark ? "#6ea3dc" : "#5b8fc9");

/** A colour between two colours written as #rrggbb: `t` of the way from the first to the second. */
export function blend(from: string, to: string, t: number): string {
  const parts = (hex: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`a colour is written #rrggbb, not ${hex}`);
    return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  };
  const [a, b] = [parts(from), parts(to)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, t))).toString(16).padStart(2, "0")).join("")}`;
}
