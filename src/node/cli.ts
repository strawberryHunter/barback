/**
 * Barback on the command line: a structure file in, a Martini 3 model out, and beads back to atoms.
 *
 *   barback molecule.pdb                 what the beads are, in the terminal
 *   barback molecule.pdb --out model/    index, mapping, topology, coordinates and the report
 *   barback molecule.pdb --json          the whole answer as JSON
 *   barback back system.gro lipid.pdb lipid.map --out atoms/    the atoms of a whole system of beads
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { analyze } from "../lib/analyze";
import { READS } from "../lib/backmap/inputs";
import { finish, look, settle, TARGETS, type Target } from "../lib/backmap/job";
import { checkLines, tell } from "../lib/backmap/summary";
import { report } from "../lib/report";
import { asText, summarize } from "./summary";

export interface Options {
  files: string[];
  out: string;
  json: boolean;
  predict: boolean;
  points: number;
  help: boolean;
}

export function parseArgs(argv: readonly string[]): Options {
  const options: Options = { files: [], out: "", json: false, predict: false, points: 960, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--predict") options.predict = true;
    else if (arg === "--out" || arg === "-o") {
      const value = argv[++i];
      if (!value) throw new Error("--out needs a directory");
      options.out = value;
    } else if (arg === "--points") {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value < 50) throw new Error(`--points needs a number of at least 50, got ${argv[i]}`);
      options.points = value;
    } else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

export const USAGE = `barback: an atomistic structure becomes a Martini 3 model, and beads become atoms again

  barback <file>...          read PDB, GRO, XYZ, MOL/SDF, MOL2 or ITP and say what the beads are
  barback <file> --out dir   also write the index, mapping, topology, coordinates and the PDF report
  barback <file> --json      the whole answer as JSON
  --predict                   work the mapping out even when the molecule has a published model
  --points <n>                points per sphere in the surface calculation (default 960)

  barback back <file>...     put the atoms back on a system of beads: give ${READS}
  barback back <file>... --out dir   also write atoms.gro, topol.top, em.mdp, relax.mdp and relax.sh
  --target <name>             ${Object.keys(TARGETS).join(", ")}: how water and ions are called and the cut-offs of the first run (default charmm)
  --temperature <K>           temperature of the short run that relax.mdp describes, in K (default 300)
  --seed <n>                  another number gives another start for the atoms (default 1)
  --json                      the whole answer as JSON
`;

export interface BackOptions {
  files: string[];
  out: string;
  target: Target;
  /** K */
  temperature: number;
  seed: number;
  json: boolean;
  help: boolean;
}

export function parseBackArgs(argv: readonly string[]): BackOptions {
  const options: BackOptions = { files: [], out: "", target: "charmm", temperature: 300, seed: 1, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--out" || arg === "-o") {
      const value = argv[++i];
      if (!value) throw new Error("--out needs a directory");
      options.out = value;
    } else if (arg === "--target") {
      const value = argv[++i];
      if (!value || !(value in TARGETS)) throw new Error(`--target needs one of ${Object.keys(TARGETS).join(", ")}, got ${value}`);
      options.target = value as Target;
    } else if (arg === "--temperature") {
      const value = Number(argv[++i]);
      if (!(value > 0 && value < 2000)) throw new Error(`--temperature needs a number of K between 0 and 2000, got ${argv[i]}`);
      options.temperature = value;
    } else if (arg === "--seed") {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 0) throw new Error(`--seed needs a whole number, got ${argv[i]}`);
      options.seed = value;
    } else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

/** `barback back`: the atoms of a system of beads. The exit code is 1 when nothing could be placed. */
export function runBack(argv: readonly string[]): { text: string; code: number } {
  const options = parseBackArgs(argv);
  if (options.help || !options.files.length) return { text: USAGE, code: options.help ? 0 : 1 };
  const { overview, ready } = look(options.files.map((file) => ({ name: basename(file), text: readFileSync(file, "utf8") })), options.target);
  if (!ready) return { text: options.json ? JSON.stringify({ overview, built: null }, null, 1) : tell(overview, null), code: 1 };
  const built = finish(ready, settle(ready, options.seed), options.target, options.temperature);
  const parts = [options.json ? JSON.stringify({ overview, atoms: built.atoms, left: built.left, checks: checkLines(built.report), report: built.report, open: built.open, files: Object.keys(built.files) }, null, 1) : tell(overview, built)];
  if (options.out) {
    mkdirSync(options.out, { recursive: true });
    for (const [name, text] of Object.entries(built.files)) writeFileSync(join(options.out, basename(name)), text);
    if (!options.json) parts.push(`wrote ${Object.keys(built.files).join(", ")} to ${options.out}`);
  } else if (!options.json) parts.push("no files written: add --out <dir>");
  return { text: parts.join("\n"), code: 0 };
}

/** Runs the command line and returns what should be printed and the exit code. */
export function run(argv: readonly string[]): { text: string; code: number } {
  if (argv[0] === "back") return runBack(argv.slice(1));
  const options = parseArgs(argv);
  if (options.help || !options.files.length) return { text: USAGE, code: options.help ? 0 : 1 };
  const parts: string[] = [];
  for (const file of options.files) {
    const analysis = analyze(readFileSync(file, "utf8"), file, { predict: options.predict, points: options.points });
    if (!analysis.molecules.length) throw new Error(`${file}: no molecule was found in this file`);
    const summary = summarize(analysis);
    parts.push(options.json ? JSON.stringify(summary, null, 1) : asText(summary));
    if (!options.out) continue;
    mkdirSync(options.out, { recursive: true });
    analysis.molecules.forEach((m, i) => {
      const stem = `${basename(file).replace(/\.[a-z0-9]+$/i, "")}${analysis.molecules.length > 1 ? `_${i + 1}` : ""}`;
      if (!m.files) {
        parts.push(`${stem}: no files written, the structure holds no positions`);
        return;
      }
      for (const [suffix, text] of [
        ["_mapping.ndx", m.files.ndx],
        ["_mapping.map", m.files.map],
        ["_cg.itp", m.files.itp],
        ["_cg.gro", m.files.gro],
      ] as const)
        writeFileSync(join(options.out, stem + suffix), text);
      writeFileSync(join(options.out, `${stem}_report.pdf`), report(analysis, i));
      parts.push(`wrote ${stem}_mapping.ndx, ${stem}_mapping.map, ${stem}_cg.itp, ${stem}_cg.gro and ${stem}_report.pdf to ${options.out}`);
    });
  }
  return { text: parts.join("\n"), code: 0 };
}

/* c8 ignore start */
if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  try {
    const { text, code } = run(process.argv.slice(2));
    process.stdout.write(`${text}\n`);
    process.exit(code);
  } catch (e) {
    process.stderr.write(`barback: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
}
/* c8 ignore stop */
