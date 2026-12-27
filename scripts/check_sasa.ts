/**
 * The surface area of BeadLens against gmx sasa on the same structures. Both use the Martini water probe of
 * 0.191 nm. The script only computes the BeadLens side and writes a plain table; the gmx side is run by the
 * shell command printed at the end, so that the numbers come from GROMACS itself.
 *
 *   npx vite-node scripts/check_sasa.ts -- structure.pdb [more files]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { readStructure } from "../src/lib/formats/structure";
import { prepare } from "../src/lib/input";
import { atomRadius, beadRadius, DEFAULT_PROBE, sasa } from "../src/lib/sasa";

const args = process.argv.slice(2).filter((a) => a !== "--");
const json = args[0] === "--json" ? args[1] : null;
const files = json ? args.slice(2) : args;
const rows: { file: string; kind: string; n: number; points: number; total: number }[] = [];

/** The beads of a coarse-grained .gro with the type of each, read from the .itp beside it. */
function beadFile(file: string): { xyz: number[][]; radius: number[]; count: number } {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const count = Number(lines[1].trim());
  const types = readFileSync(file.replace(/\.gro$/, ".itp"), "utf8")
    .split(/\[\s*atoms\s*\]/)[1]
    .split("[")[0]
    .split("\n")
    .map((l) => l.split(";")[0].trim().split(/\s+/))
    .filter((f) => f.length >= 7 && /^\d+$/.test(f[0]))
    .map((f) => f[1]);
  if (types.length !== count) throw new Error(`${file}: ${count} beads in the .gro, ${types.length} in the .itp`);
  const xyz = lines.slice(2, 2 + count).map((l) => [l.slice(20, 28), l.slice(28, 36), l.slice(36, 44)].map(Number));
  return { xyz, radius: types.map(beadRadius), count };
}

for (const file of files) {
  const name = file.split("/").pop()!;
  const beads = file.endsWith(".gro");
  const raw = beads ? null : readStructure(readFileSync(file, "utf8"), name);
  const read = beads ? beadFile(file) : { xyz: raw!.atoms.map((a) => a.xyz.map((v) => v / 10)), radius: raw!.atoms.map((a) => atomRadius(a.el)), count: raw!.atoms.length };
  const { xyz, radius } = read;
  for (const points of json ? [960, 4800] : [240, 960, 4800]) {
    const t0 = performance.now();
    const { total } = sasa(xyz, radius, DEFAULT_PROBE, points);
    rows.push({ file, kind: beads ? "cg" : "aa", n: read.count, points, total });
    if (!json)
      console.log(`${name.padEnd(28)} ${beads ? "beads" : "atoms"} ${String(read.count).padStart(4)}  points ${String(points).padStart(5)}  ${total.toFixed(4)} nm^2  ${(performance.now() - t0).toFixed(0)} ms`);
  }
  if (raw && !json) {
    const { molecules } = prepare(raw);
    console.log(`  ${molecules.length} molecule(s), ${molecules[0].chem.atoms.length} heavy atoms`);
  }
  // the radii file gmx sasa needs for a coarse-grained structure, whose bead names it does not know
  if (beads && json) {
    const lines = readFileSync(file.replace(/\.gro$/, ".itp"), "utf8")
      .split(/\[\s*atoms\s*\]/)[1]
      .split("[")[0]
      .split("\n")
      .map((l) => l.split(";")[0].trim().split(/\s+/))
      .filter((f) => f.length >= 7 && /^\d+$/.test(f[0]));
    writeFileSync(file.replace(/\.gro$/, ".vdwradii.dat"), `${lines.map((f) => `???  ${f[4].padEnd(5)} ${beadRadius(f[1]).toFixed(3)}`).join("\n")}\n`);
  }
}
if (json) writeFileSync(json, `${JSON.stringify(rows)}\n`);
else console.log(`\ngmx: gmx sasa -f FILE -s FILE -o out.xvg -probe ${DEFAULT_PROBE} -ndots 4800 -surface 0`);
