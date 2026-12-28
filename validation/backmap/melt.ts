/**
 * A melt whose atoms are known is turned into beads and back: npx vite-node scripts/check_backmap.ts
 * The answer was made by validation/melt/make-melt.py. Every chain starts from the structure of the test molecule,
 * which is another shape than any in the melt.
 */
import { readFileSync } from "node:fs";
import { check } from "../../src/lib/backmap/check";
import { place, type Copy } from "../../src/lib/backmap/place";
import { beadsAt, load } from "./molecules";

export interface Melt {
  molecule: string;
  chains: number;
  /** nm */
  box: [number, number, number];
  /** g/cm3 */
  density: number;
  /** nm, chain after chain, no chain cut by the edge of the box */
  positions: number[];
}

export const readMelt = (): Melt => JSON.parse(readFileSync(new URL("./melt/polystyrene-melt.json", import.meta.url), "utf8")) as Melt;

export function compareMelt(seed = 1) {
  const melt = readMelt();
  const kind = load(melt.molecule);
  const count = kind.molecule.atoms.length;
  const answer = Float64Array.from(melt.positions);
  const copies: Copy[] = Array.from({ length: melt.chains }, (_, m) => ({ kind, beads: beadsAt(kind, answer.subarray(3 * count * m, 3 * count * (m + 1))) }));
  const start = performance.now();
  const placed = place(copies, melt.box, { seed });
  const time = performance.now() - start;
  const heavy = kind.molecule.atoms.flatMap(({ element }, i) => (element === "H" ? [] : [i]));
  // nm, heavy atoms, for every chain
  const off = copies.map((_, m) => Math.sqrt(heavy.reduce((sum, a) => sum + [0, 1, 2].reduce((s, axis) => s + (placed.positions[3 * (count * m + a) + axis] - answer[3 * (count * m + a) + axis]) ** 2, 0), 0) / heavy.length));
  return { melt, atoms: count * melt.chains, off: { mean: off.reduce((sum, v) => sum + v, 0) / off.length, most: Math.max(...off) }, report: check(copies, placed, melt.box), time };
}
