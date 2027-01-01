/**
 * Runs the engine on molecules nobody has modelled (scripts/make_molecules.py), to see that it holds.
 *
 *   npx vite-node scripts/check_made.ts -- made.json [sdf folder]
 *
 * There is no published model of these molecules, so nothing here says the answer is right. What is checked is that
 * every heavy atom ends in a bead and only a shared one in two, that no bead holds more atoms than the largest
 * published bead (6, of which at most 2 are shared), that every type is one the published models use, that the same
 * molecule with its atoms numbered backwards gives the same model — up to the symmetry of the molecule, which may
 * name another image of the same mapping, as the benchmark counts it — and that the files come
 * out, with a topology that holds the molecule in one piece.
 * It also counts the beads that the made molecules keep from their published parents (scripts/made.ts), which the
 * mapping network is trained to hold. Writes validation/made.json.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { keptBeads, piecesOf, readMade, type Made } from "./made";
import { join } from "node:path";
import { analyze } from "../src/lib/analyze";
import { autoMap, createEngine } from "../src/lib/automap";
import { sameMapping } from "../src/lib/compare";
import { library } from "../src/lib/library";
import type { Tile } from "../src/lib/tiles";
import { perceive, type Chem } from "../src/lib/perceive";
import { readTypeTrees } from "../src/lib/typetrees";
import treeFile from "../src/data/typetrees.json";

const args = process.argv.slice(2).filter((a) => a !== "--");
const [file, folder] = args;
if (!file) throw new Error("say which molecules to try: npx vite-node scripts/check_made.ts -- made.json [sdf folder]");

const made = readMade(file);
const engine = createEngine(library());
const known = new Set(readTypeTrees(treeFile as never).types);
const hold = { molecules: 0, beads: 0 };
const chemOf = (m: Made, order?: number[]): Chem => {
  const at = order ?? m.atoms.map((_, i) => i);
  const place = new Map(at.map((a, i) => [a, i]));
  return perceive({ atoms: at.map((a) => ({ el: m.atoms[a][0], nH: m.atoms[a][1] })), bonds: m.bonds.map(([a, b]) => [place.get(a)!, place.get(b)!]) });
};
const cut = (beads: { atoms: number[] }[], back: (a: number) => number) => beads.filter((b) => b.atoms.length).map((b) => b.atoms.map(back).sort((x, y) => x - y).join("-")).sort().join(" ");
/** The beads of a run as tiles in the numbering of the first run, so two runs can be compared up to symmetry. */
const asTiles = (beads: { atoms: number[]; shared: number[] }[], back: (a: number) => number): Tile[] =>
  beads.filter((b) => b.atoms.length).map((b) => ({ atoms: b.atoms.map(back).sort((x, y) => x - y), shared: b.shared.map(back).sort((x, y) => x - y) }));

const trouble: { id: string; what: string }[] = [];
const sizes = new Map<number, number>();
const byHow = new Map<string, { molecules: number; beads: number; sure: number }>();
let beads = 0;
let sure = 0;
let worst = { id: "", probability: 1 };
const started = Date.now();
for (const m of made) {
  const chem = chemOf(m);
  const keeps = keptBeads(m, chem).length;
  hold.molecules += Number(keeps > 0);
  hold.beads += keeps;
  let map;
  try {
    map = autoMap(chem, engine, { predict: true });
  } catch (e) {
    trouble.push({ id: m.id, what: `it stopped: ${(e as Error).message}` });
    continue;
  }
  const real = map.beads.filter((b) => b.atoms.length);
  const times = new Array<number>(chem.atoms.length).fill(0);
  const asShared = new Array<number>(chem.atoms.length).fill(0);
  for (const b of real)
    for (const a of b.atoms) {
      times[a] += 1;
      if (b.shared.includes(a)) asShared[a] += 1;
    }
  const odd = times.flatMap((n, a) => (n === 1 || (n === 2 && asShared[a] === 2) ? [] : [a]));
  if (odd.length) trouble.push({ id: m.id, what: `the atoms ${odd.join(" ")} are in ${odd.map((a) => times[a]).join(" ")} beads, shared by ${odd.map((a) => asShared[a]).join(" ")}` });
  for (const b of real) {
    sizes.set(b.atoms.length, (sizes.get(b.atoms.length) ?? 0) + 1);
    // the largest published bead has 6 heavy atoms, of which at most 2 are shared with another bead
    if (b.atoms.length > 6 || b.shared.length > 2) trouble.push({ id: m.id, what: `a bead of ${b.atoms.length} heavy atoms, ${b.shared.length} shared` });
    if (!known.has(b.type)) trouble.push({ id: m.id, what: `the type "${b.type}" is in no published model` });
  }
  const p = map.coverProbability;
  if (!(p >= 0 && p <= 1 + 1e-9)) trouble.push({ id: m.id, what: `the mapping has the probability ${p}` });
  if (p < worst.probability) worst = { id: m.id, probability: p };
  beads += real.length;
  sure += real.filter((b) => b.mappingProbability > 0.5).length;
  const line = byHow.get(m.how) ?? { molecules: 0, beads: 0, sure: 0 };
  byHow.set(m.how, { molecules: line.molecules + 1, beads: line.beads + real.length, sure: line.sure + real.filter((b) => b.mappingProbability > 0.5).length });
  // the same molecule with its atoms numbered backwards
  // Beads that the symmetry of the molecule exchanges are the same model, as the benchmark counts them: the engine
  // may name another image of one mapping when the atoms come in another order, and that is not a different answer.
  const order = m.atoms.map((_, i) => m.atoms.length - 1 - i);
  const other = autoMap(chemOf(m, order), engine, { predict: true });
  const mine = asTiles(map.beads, (a) => a);
  const backwards = asTiles(other.beads, (a) => order[a]);
  if (!sameMapping(chem, mine, backwards)) trouble.push({ id: m.id, what: "the beads change when the atoms are numbered backwards" });
  else if (cut(other.beads, (a) => order[a]) === cut(map.beads, (a) => a)) {
    // the same beads atom for atom: then the types must be the same too
    const one = map.beads.filter((b) => b.atoms.length).map((b) => [b.atoms.map((a) => a).sort((x, y) => x - y).join("-"), b.type] as const).sort();
    const two = other.beads.filter((b) => b.atoms.length).map((b) => [b.atoms.map((a) => order[a]).sort((x, y) => x - y).join("-"), b.type] as const).sort();
    if (one.map((x) => x.join()).join(" ") !== two.map((x) => x.join()).join(" ")) trouble.push({ id: m.id, what: "the types change when the atoms are numbered backwards" });
  } else {
    // another image of the same mapping: the types of the molecule must still be the same, bead for bead
    const types = (beads: { atoms: number[]; type: string }[]) => beads.filter((b) => b.atoms.length).map((b) => b.type).sort().join(" ");
    if (types(map.beads) !== types(other.beads)) trouble.push({ id: m.id, what: "the types change when the atoms are numbered backwards" });
  }
}

const files: { tried: number; written: number; beads: number } = { tried: 0, written: 0, beads: 0 };
if (folder)
  for (const name of readdirSync(folder).filter((f) => f.endsWith(".sdf"))) {
    files.tried += 1;
    try {
      const result = analyze(readFileSync(join(folder, name), "utf8"), name).molecules[0];
      if (!result.files?.itp.includes("[ moleculetype ]") || !result.files.gro.trim()) throw new Error("the topology or the coordinates are empty");
      // a title, the number of beads and the box stand around the beads; one without atoms marks a centre and is there too
      if (result.files.gro.trim().split("\n").length !== result.beads.length + 3) throw new Error("the coordinates do not hold every bead");
      const pieces = piecesOf(result.files.itp);
      if (pieces !== 1) throw new Error(`the topology leaves the molecule in ${pieces} pieces`);
      files.written += 1;
      files.beads += result.beads.length;
    } catch (e) {
      trouble.push({ id: name, what: `the files were not written: ${(e as Error).message}` });
    }
  }

const out = {
  made: made.length,
  beads,
  "beads the model is sure of, %": Math.round((1000 * sure) / beads) / 10,
  "heavy atoms in a bead": Object.fromEntries([...sizes].sort((a, b) => a[0] - b[0])),
  "kept from the published parents": hold,
  "by the way it was made": Object.fromEntries([...byHow].map(([k, v]) => [k, { ...v, "sure, %": Math.round((1000 * v.sure) / v.beads) / 10 }])),
  "least likely mapping": worst,
  files,
  trouble,
};
writeFileSync(new URL("../validation/made.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(JSON.stringify({ ...out, trouble: trouble.slice(0, 10) }, null, 1));
console.log(`${trouble.length} molecules in trouble, ${((Date.now() - started) / 1000).toFixed(0)} s`);
