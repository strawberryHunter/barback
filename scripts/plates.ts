/**
 * Writes src/data/plates.json: the example molecules of the first screen as the engine maps them, heavy atoms and beads
 * with their places in Å, so that the painted figures stand there before the engine is loaded.
 *   npx vite-node scripts/plates.ts -- write
 */
import { readFileSync, writeFileSync } from "node:fs";
import { analyze } from "../src/lib/analyze";
import { createEngine } from "../src/lib/automap";
import { library } from "../src/lib/library";
import { EXAMPLES } from "../src/lib/menu";

/** An element or a bead type, and its place in Å. */
export type Placed = [string, number, number, number];
export type Plates = Record<string, { atoms: Placed[]; beads: Placed[] }>;

const placed = (word: string, at: readonly number[]): Placed => [word, ...(at.map((v) => Math.round(v * 100) / 100) as [number, number, number])];

export function plates(): Plates {
  const engine = createEngine(library());
  return Object.fromEntries(
    EXAMPLES.map(({ file }) => {
      const [m] = analyze(readFileSync(`public/example/${file}`, "utf8"), file, { engine, points: 100 }).molecules;
      if (!m?.positions.length) throw new Error(`${file}: no molecule with places for its beads`);
      return [file, { atoms: m.chem.atoms.map((a, i) => placed(a.el, m.xyz[i])), beads: m.beads.map((b, i) => placed(b.type, m.positions[i])) }];
    }),
  );
}

if (process.argv.includes("write")) {
  const all = plates();
  writeFileSync("src/data/plates.json", `{\n${Object.entries(all).map(([file, p]) => `  ${JSON.stringify(file)}: ${JSON.stringify(p)}`).join(",\n")}\n}\n`);
  for (const [file, p] of Object.entries(all)) console.log(file, p.atoms.length, "heavy atoms", p.beads.length, "beads");
}
