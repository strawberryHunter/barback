/**
 * Writes the example of the way back that the page offers: a melt of polystyrene as beads, with the structure and
 * the map of one chain (public/example/back/). The melt is the one of validation/backmap/melt, whose atoms are known.
 *
 *   npx vite-node scripts/make_back_example.ts -- write
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeGro } from "../src/lib/backmap/gro";
import type { Given } from "../src/lib/backmap/inputs";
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
    { name: "polystyrene8.pdb", text: pdbOf(kind.molecule) },
    { name: "polystyrene8.map", text: readFileSync(new URL(`../validation/backmap/molecules/${melt.molecule}.map`, import.meta.url), "utf8") },
  ];
}

// only on the word `write`, as scripts/benchmark.ts does: a test that imports this file writes nothing
if (process.argv.slice(2).filter((a) => a !== "--")[0] === "write") {
  mkdirSync(FOLDER, { recursive: true });
  for (const { name, text } of exampleFiles()) {
    writeFileSync(new URL(name, FOLDER), text);
    console.log(`${name}: ${(text.length / 1024).toFixed(1)} kB`);
  }
}
