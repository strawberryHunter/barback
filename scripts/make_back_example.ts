/**
 * Writes the examples of the way back that the page offers. Lengths are nm.
 *
 *   public/example/back/        a melt of polystyrene as beads, with the structure and the map of one chain. The melt
 *                               is the one of validation/backmap/melt, whose atoms are known.
 *   public/example/back-drug/   ibuprofen in Martini water: the beads and the map are what Barback itself makes of
 *                               public/example/ibuprofen.pdb, so this is the round trip from atoms to beads and back.
 *
 *   npx vite-node scripts/make_back_example.ts -- write
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { analyze } from "../src/lib/analyze";
import { readGro, writeGro } from "../src/lib/backmap/gro";
import type { Given } from "../src/lib/backmap/inputs";
import { dice } from "../src/lib/backmap/place";
import { pdbOf } from "../src/lib/backmap/testing";
import { readMelt } from "../validation/backmap/melt";
import { beadsAt, load } from "../validation/backmap/molecules";

export const FOLDER = new URL("../public/example/back/", import.meta.url);

/** The three files of the example: the beads of the whole melt, and one chain with all its atoms and its map. */
export function exampleFiles(): Given[] {
  const melt = readMelt();
  const kind = load(melt.molecule);
  const count = kind.molecule.atoms.length;
  const answer = Float64Array.from(melt.positions);
  const positions: number[] = [];
  const atoms: { name: string; residue: string; residueNumber: number }[] = [];
  for (let chain = 0; chain < melt.chains; chain++) {
    positions.push(...beadsAt(kind, answer.subarray(3 * count * chain, 3 * count * (chain + 1))));
    for (const { name } of kind.beads) atoms.push({ name, residue: "PS8", residueNumber: chain + 1 });
  }
  return [
    { name: "polystyrene-melt.gro", text: writeGro({ title: `${melt.chains} chains of polystyrene, eight units each, as beads`, atoms, positions: Float64Array.from(positions), box: melt.box }) },
    // the residue is called what the beads are called, so that the page and topol.top say PS8 and not MOL
    { name: "polystyrene8.pdb", text: pdbOf(kind.molecule).replace(/^((?:ATOM  |HETATM).{11})MOL/gm, "$1PS8") },
    { name: "polystyrene8.map", text: readFileSync(new URL(`../validation/backmap/molecules/${melt.molecule}.map`, import.meta.url), "utf8") },
  ];
}

export const DRUG_FOLDER = new URL("../public/example/back-drug/", import.meta.url);

/** How the example of ibuprofen in water is laid out. Lengths are nm. */
export const DRUG_BOX = {
  /** molecules of ibuprofen */
  drugs: 12,
  /** water beads along one side; one bead of Martini water takes a cube of about 0.494 nm (8.3 beads in a nm\u00b3) */
  lattice: 7,
  spacing: 0.494,
  /** no two beads of different molecules start closer than this: a regular bead is 0.47 nm across */
  apart: 0.47,
  /** how far a water bead is moved off its lattice point at most, so the water does not look like a crystal */
  jitter: 0.04,
};

/** A turn in space picked evenly from all turns, as a matrix, from three numbers between 0 and 1 (K. Shoemake, Graphics Gems III, 1992). */
export function turn(u: number, v: number, w: number): number[][] {
  const [a, b] = [Math.sqrt(1 - u), Math.sqrt(u)];
  const [x, y, z, s] = [a * Math.sin(2 * Math.PI * v), a * Math.cos(2 * Math.PI * v), b * Math.sin(2 * Math.PI * w), b * Math.cos(2 * Math.PI * w)];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * s), 2 * (x * z + y * s)],
    [2 * (x * y + z * s), 1 - 2 * (x * x + z * z), 2 * (y * z - x * s)],
    [2 * (x * z - y * s), 2 * (y * z + x * s), 1 - 2 * (x * x + y * y)],
  ];
}

/** nm between two points in a box that repeats, by the nearest copy. */
export function nearest(p: readonly number[], q: readonly number[], side: number): number {
  return Math.hypot(...[0, 1, 2].map((axis) => {
    const d = p[axis] - q[axis];
    return d - side * Math.round(d / side);
  }));
}

/** The three files of the second example: twelve molecules of ibuprofen as beads in Martini water, the atoms of one, and its map. */
export function drugInWater(): Given[] {
  const pdb = readFileSync(new URL("../public/example/ibuprofen.pdb", import.meta.url), "utf8");
  const files = analyze(pdb, "ibuprofen.pdb", { points: 240 }).molecules[0]?.files;
  if (!files) throw new Error("Barback wrote no files for public/example/ibuprofen.pdb, so there are no beads to put in water.");
  const one = readGro(files.gro);
  const beads = one.atoms.length;
  const middle = [0, 1, 2].map((axis) => one.positions.reduce((sum, v, i) => (i % 3 === axis ? sum + v : sum), 0) / beads);
  const side = DRUG_BOX.lattice * DRUG_BOX.spacing;
  const random = dice(7);
  const placed: number[][] = [];
  const atoms: { name: string; residue: string; residueNumber: number }[] = [];
  for (let molecule = 0; molecule < DRUG_BOX.drugs; molecule++) {
    let tries = 0;
    for (;;) {
      if (++tries > 20000) throw new Error(`No free place was found for molecule ${molecule + 1} of ${DRUG_BOX.drugs} in a box of ${side} nm.`);
      const matrix = turn(random(), random(), random());
      const at = [random() * side, random() * side, random() * side];
      const here = Array.from({ length: beads }, (_, i) => {
        const local = [0, 1, 2].map((axis) => one.positions[3 * i + axis] - middle[axis]);
        return [0, 1, 2].map((axis) => at[axis] + matrix[axis][0] * local[0] + matrix[axis][1] * local[1] + matrix[axis][2] * local[2]);
      });
      if (here.some((p) => placed.some((q) => nearest(p, q, side) < DRUG_BOX.apart))) continue;
      placed.push(...here);
      for (const { name, residue } of one.atoms) atoms.push({ name, residue, residueNumber: molecule + 1 });
      break;
    }
  }
  const drugBeads = placed.length;
  let water = 0;
  for (let i = 0; i < DRUG_BOX.lattice; i++)
    for (let j = 0; j < DRUG_BOX.lattice; j++)
      for (let k = 0; k < DRUG_BOX.lattice; k++) {
        const p = [i, j, k].map((n) => (n + 0.5) * DRUG_BOX.spacing + (2 * random() - 1) * DRUG_BOX.jitter);
        if (placed.slice(0, drugBeads).some((q) => nearest(p, q, side) < DRUG_BOX.apart)) continue;
        placed.push(p);
        atoms.push({ name: "W", residue: "W", residueNumber: DRUG_BOX.drugs + ++water });
      }
  return [
    { name: "ibuprofen-in-water.gro", text: writeGro({ title: `${DRUG_BOX.drugs} molecules of ibuprofen in ${water} beads of Martini water`, atoms, positions: Float64Array.from(placed.flat()), box: [side, side, side] }) },
    { name: "ibuprofen.pdb", text: pdb },
    { name: "ibuprofen.map", text: files.map },
  ];
}

// only on the word `write`, as scripts/benchmark.ts does: a test that imports this file writes nothing
if (process.argv.slice(2).filter((a) => a !== "--")[0] === "write") {
  for (const [folder, files] of [[FOLDER, exampleFiles()], [DRUG_FOLDER, drugInWater()]] as const) {
    mkdirSync(folder, { recursive: true });
    for (const { name, text } of files) {
      writeFileSync(new URL(name, folder), text);
      console.log(`${name}: ${(text.length / 1024).toFixed(1)} kB`);
    }
  }
}
