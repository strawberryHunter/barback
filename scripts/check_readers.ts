/**
 * Checks the readers on structures whose answer is known: every file is read as it is (hydrogens included) and
 * again with its hydrogens deleted. The bonds must come out the same, and the hydrogen counts of the valence
 * rule must equal the hydrogens that were deleted.
 *
 *   npx vite-node scripts/check_readers.ts -- file.pdb [more files]
 */
import { readFileSync } from "node:fs";
import { readStructure } from "../src/lib/formats/structure";
import { prepare } from "../src/lib/input";

const files = process.argv.slice(2).filter((a) => a !== "--");
let same = 0;
const wrong: string[] = [];
const bondTrouble: string[] = [];
let atoms = 0;
let hydrogens = 0;
const examples: string[] = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const parts = file.split("/");
  const name = parts.slice(-1)[0] === "single.pdb" ? parts.slice(-3, -1).join("/") : parts.slice(-1)[0];
  let full, bare;
  try {
    full = prepare(readStructure(text, parts.slice(-1)[0]));
    const stripped = text
      .split(/\r?\n/)
      .filter((line) => !/^(ATOM {2}|HETATM)/.test(line) || !/^\s*H/.test(line.slice(12, 16).trim()))
      .filter((line) => !line.startsWith("CONECT"))
      .join("\n");
    bare = prepare(readStructure(stripped, parts.slice(-1)[0]));
  } catch (error) {
    wrong.push(`${name}: ${(error as Error).message}`);
    continue;
  }
  const a = full.molecules.filter((m) => m.kind === "molecule");
  const b = bare.molecules.filter((m) => m.kind === "molecule");
  if (a.length !== 1 || b.length !== 1) {
    wrong.push(`${name}: ${a.length} molecules with hydrogens, ${b.length} without`);
    continue;
  }
  const want = a[0].chem;
  const got = b[0].chem;
  atoms += want.atoms.length;
  hydrogens += want.atoms.reduce((t, x) => t + x.nH, 0);
  const sameBonds = want.bonds.length === got.bonds.length && want.bonds.every(([i, j], k) => got.bonds[k][0] === i && got.bonds[k][1] === j);
  const badH = want.atoms.filter((x, i) => x.nH !== got.atoms[i]?.nH);
  if (!sameBonds) bondTrouble.push(`${name} (${want.bonds.length} bonds with hydrogens, ${got.bonds.length} without)`);
  else if (badH.length) {
    wrong.push(`${name}: ${badH.length} of ${want.atoms.length} atoms with another hydrogen count`);
    if (examples.length < 30)
      examples.push(
        `  ${name}: ` +
          want.atoms
            .map((x, i) => (x.nH === got.atoms[i].nH ? "" : `${x.el}${i} ${x.nH}->${got.atoms[i].nH}`))
            .filter(Boolean)
            .join(", "),
      );
  } else same++;
}
console.log(`${files.length} files, ${atoms} heavy atoms, ${hydrogens} hydrogens`);
console.log(`${same} give the same bonds and the same hydrogen counts without their hydrogens`);
if (bondTrouble.length) console.log(`other bonds: ${bondTrouble.length}\n  ${bondTrouble.join("\n  ")}`);
if (wrong.length) console.log(`other hydrogen counts or unreadable: ${wrong.length}\n  ${wrong.slice(0, 20).join("\n  ")}`);
if (examples.length) console.log(examples.join("\n"));
