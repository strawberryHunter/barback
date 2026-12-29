/**
 * Bond lengths and angles of Barback's models in a coarse-grained run, against the atomistic run they stand for.
 *
 *   npx vite-node scripts/check_bonded.ts -- <name> <structure.pdb> <atomistic.pdb> <model.itp> <model.gro> <measured.itp> <measured.gro> [K]
 *
 * <structure.pdb>   the molecule with all its atoms; <atomistic.pdb> its trajectory, the same atoms in the same order
 * <model.itp>       the topology Barback writes from the structure alone, <model.gro> the frames of the molecule in a
 *                   coarse-grained run with it (gmx trjconv -pbc mol, the molecule only)
 * <measured.itp>    the topology with the lengths, angles and force constants of the atomistic trajectory
 *                   (barback cg --trajectory), <measured.gro> the frames of a run with that one
 *
 * Lengths are in nm, angles in degrees. Puts the molecule into validation/bonded.json, in place of an earlier entry
 * of the same name; `how` in that file says how the runs were made.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { analyze } from "../src/lib/analyze";
import { apart, measure, readBonded, type BondedTerm } from "../src/lib/bonded";
import { readFrames } from "../src/lib/trajectory";
import { beadName } from "../src/lib/writers";

const args = process.argv.slice(2).filter((a) => a !== "--");
if (args.length < 7) throw new Error("give: <name> <structure.pdb> <atomistic.pdb> <model.itp> <model.gro> <measured.itp> <measured.gro> [K]");
const [name, structure, atomistic, modelItp, modelGro, measuredItp, measuredGro] = args;
const temperature = args[7] ? Number(args[7]) : 300;

const analysis = analyze(readFileSync(structure, "utf8"), structure, { trajectory: { text: readFileSync(atomistic, "utf8"), filename: atomistic, temperature } });
if (analysis.molecules.length !== 1) throw new Error(`${structure} holds ${analysis.molecules.length} molecules, one is expected`);
const molecule = analysis.molecules[0];
const bonded = molecule.bonded;
if (!bonded || !molecule.files) throw new Error(`${structure} gave no bonded terms: it holds no positions`);

/** The same terms in a coarse-grained run: the frames hold the beads of the molecule in the order of the topology. */
function inRun(itp: string, gro: string): BondedTerm[] {
  const frames = readFrames(readFileSync(gro, "utf8"), gro);
  if (frames.atoms !== molecule.beads.length) throw new Error(`${gro} has ${frames.atoms} particles in a frame, the model ${molecule.beads.length} beads`);
  const terms = measure(readBonded(readFileSync(itp, "utf8")), frames.xyz[0], frames.xyz);
  if (terms.length !== bonded!.terms.length || terms.some((t, k) => t.kind !== bonded!.terms[k].kind || t.beads.join() !== bonded!.terms[k].beads.join())) throw new Error(`${itp} does not hold the bonds of the model of ${structure}`);
  console.log(`${gro}: ${frames.xyz.length} frames of ${frames.atoms} beads`);
  return terms;
}
const plain = inRun(modelItp, modelGro);
const measured = inRun(measuredItp, measuredGro);

const round = (x: number, n: number) => Number(x.toFixed(n));
const terms = bonded.terms.map((t, k) => {
  const n = t.kind === "angle" ? 1 : 3;
  const pair = (of: BondedTerm) => ({ mean: round(of.mean, n), sd: round(of.sd, n) });
  return { kind: t.kind, beads: t.beads.map((b) => beadName(molecule.beads[b], b, molecule.chem)), atoms: pair(t), model: pair(plain[k]), measured: pair(measured[k]) };
});
const off = (which: "model" | "measured", angles: boolean, what: "mean" | "sd") => {
  const far = apart(terms, which, angles, what);
  return far === null ? null : round(far, angles ? 1 : 3);
};
const side = (which: "model" | "measured") => ({
  "length off, nm (mean of the absolute differences of the means)": off(which, false, "mean"),
  "angle off, degrees (mean of the absolute differences of the means)": off(which, true, "mean"),
  "spread of the angles off, degrees": off(which, true, "sd"),
});
const entry = {
  molecule: name,
  beads: molecule.beads.length,
  lengths: terms.filter((t) => t.kind !== "angle").length,
  angles: terms.filter((t) => t.kind === "angle").length,
  temperature,
  "frames of the atomistic run": bonded.frames,
  "the model as Barback writes it": side("model"),
  "with the measured lengths, angles and force constants": side("measured"),
  terms,
};
console.log(`${name}: ${entry.beads} beads, ${entry.lengths} lengths, ${entry.angles} angles, ${bonded.frames} atomistic frames`);
for (const t of terms) console.log(`  ${t.kind.padEnd(10)} ${t.beads.join("-").padEnd(16)} atoms ${t.atoms.mean} +/- ${t.atoms.sd}   model ${t.model.mean} +/- ${t.model.sd}   measured ${t.measured.mean} +/- ${t.measured.sd}`);
console.log("  the model as written:", JSON.stringify(entry["the model as Barback writes it"]));
console.log("  with measured values:", JSON.stringify(entry["with the measured lengths, angles and force constants"]));

const FILE = new URL("../validation/bonded.json", import.meta.url);
const HOW =
  "Atomistic: one molecule in TIP3P water, OpenFF Sage 2.1.0 with AM1-BCC charges, GROMACS, 300 K and 1 bar, 2 fs, bonds to hydrogen constrained, 4 ns of which the first 0.5 ns are left out, a frame every 2 ps. " +
  "Coarse-grained: the run folder Barback writes (Martini 3 water, 300 K, 1 bar, 20 fs), 20 ns with a frame every 10 ps, once with the topology as Barback writes it from the structure alone and once with the topology that holds the lengths, angles and force constants of the atomistic trajectory. " +
  "Every frame of the atomistic run is mapped to beads; lengths in nm, angles in degrees.";
const before = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as { molecules: { molecule: string }[] }) : { molecules: [] };
const molecules = [...before.molecules.filter((m) => m.molecule !== name), entry].sort((a, b) => a.molecule.localeCompare(b.molecule));
writeFileSync(FILE, `${JSON.stringify({ what: "bond lengths and angles of Barback's models in a coarse-grained run against the atomistic run of the same molecule", how: HOW, molecules }, null, 1)}\n`);
