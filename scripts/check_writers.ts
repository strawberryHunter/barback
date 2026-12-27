/**
 * End to end on a published molecule: read its atomistic file, map it, write the files, and compare the index
 * file with the published one. The topology is written out so that gmx grompp can be run on it.
 *
 *   npx vite-node scripts/check_writers.ts -- out-folder molecule.pdb published.ndx [more pairs]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { autoMap, createEngine } from "../src/lib/automap";
import { beadPositions } from "../src/lib/geometry";
import { library } from "../src/lib/library";
import { readStructure } from "../src/lib/formats/structure";
import { prepare } from "../src/lib/input";
import { writeGro, writeItp, writeMap, writeNdx, type WriteInput } from "../src/lib/writers";

const args = process.argv.slice(2).filter((a) => a !== "--");
const folder = args[0];
mkdirSync(folder, { recursive: true });
const engine = createEngine(library());

/** The groups of an .ndx file as sorted lists of numbers, so that the order inside a group does not matter. */
function groups(text: string): number[][] {
  const out: number[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) out.push([]);
    else if (line.trim() && out.length) out[out.length - 1].push(...line.trim().split(/\s+/).map(Number));
  }
  return out.map((g) => g.sort((a, b) => a - b));
}

let same = 0;
let checked = 0;
for (let i = 1; i + 1 < args.length + 1; i += 2) {
  const file = args[i];
  const id = file.split("/").pop()!.split("_")[0].replace(/\.[a-z0-9]+$/i, "");
  const raw = readStructure(readFileSync(file, "utf8"), file.split("/").pop());
  const { molecules } = prepare(raw);
  const m = molecules.find((x) => x.kind === "molecule");
  if (!m) throw new Error(`${file}: no molecule to map`);
  const mapped = autoMap(m.chem, engine);
  const hydrogenNumbers = raw.atoms.map((_, k) => k + 1);
  const input: WriteInput = {
    name: id,
    chem: m.chem,
    beads: mapped.beads,
    hydrogens: m.hydrogens,
    atomNames: raw.atoms.map((a) => a.name),
    heavyNumbers: m.heavy.map((k) => k + 1),
    hydrogenNumbers,
    xyz: m.xyz,
    hydrogenXyz: raw.atoms.map((a) => a.xyz),
  };
  const positions = beadPositions(mapped.beads, m.xyz, m.hydrogens, raw.atoms.map((a) => a.xyz));
  const ndx = writeNdx(input);
  const { text, notes } = writeItp(input, positions);
  writeFileSync(`${folder}/${id}.itp`, text);
  writeFileSync(`${folder}/${id}.gro`, writeGro(input, positions));
  writeFileSync(`${folder}/${id}.ndx`, ndx);
  writeFileSync(`${folder}/${id}.map`, writeMap(input));
  const published = args[i + 1] ? groups(readFileSync(args[i + 1], "utf8")) : null;
  if (published) {
    checked++;
    const mine = groups(ndx);
    const equal = mine.length === published.length && mine.every((g, k) => g.join(" ") === published[k].join(" "));
    if (equal) same++;
    else
      console.log(
        `${id}: the index file differs\n  BeadLens  ${mine.map((g) => g.join(",")).join(" | ")}\n  published ${published.map((g) => g.join(",")).join(" | ")}`,
      );
  }
  console.log(`${id}: ${mapped.origin}, ${mapped.beads.length} beads (${mapped.beads.map((b) => b.type).join(" ")})${notes.length ? `\n  ${notes.join("\n  ")}` : ""}`);
}
console.log(`${same} of ${checked} index files equal the published one; files are in ${folder}`);
