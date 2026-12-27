/**
 * BeadLens on the command line: a structure file in, a Martini 3 model out.
 *
 *   beadlens molecule.pdb                 what the beads are, in the terminal
 *   beadlens molecule.pdb --out model/    index, mapping, topology, coordinates and the report
 *   beadlens molecule.pdb --json          the whole answer as JSON
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { analyze } from "../lib/analyze";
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

export const USAGE = `beadlens: an atomistic structure becomes a Martini 3 model

  beadlens <file>...          read PDB, GRO, XYZ, MOL/SDF, MOL2 or ITP and say what the beads are
  beadlens <file> --out dir   also write the index, mapping, topology, coordinates and the PDF report
  beadlens <file> --json      the whole answer as JSON
  --predict                   work the mapping out even when the molecule has a published model
  --points <n>                points per sphere in the surface calculation (default 960)
`;

/** Runs the command line and returns what should be printed and the exit code. */
export function run(argv: readonly string[]): { text: string; code: number } {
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
    process.stderr.write(`beadlens: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
}
/* c8 ignore stop */
