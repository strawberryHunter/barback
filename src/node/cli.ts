/**
 * Barback on the command line: a structure file in, a Martini 3 model out, and beads back to atoms.
 *
 *   barback cg molecule.pdb                   what the beads are, in the terminal (the word cg may be left out)
 *   barback cg molecule.pdb --out model/      index, mapping, topology, coordinates and the report
 *   barback cg molecule.pdb --json            the whole answer as JSON
 *   barback check system.gro lipid.pdb lipid.map              can the atoms be placed, and what is missing
 *   barback backmap system.gro lipid.pdb lipid.map --out atoms/    the atoms of a whole system of beads
 *
 * It ends with 0 when all is done, with 1 when it could do nothing and with 2 when there is something to look at.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { analyze } from "../lib/analyze";
import { READS } from "../lib/backmap/inputs";
import { TARGETS, type Target } from "../lib/backmap/job";
import { wrap } from "../lib/backmap/summary";
import { buildKit, FORCEFIELD_URL } from "../lib/kit";
import { report } from "../lib/report";
import { gather, lookAt, placeOn, VERSION } from "./back";
import { asText, summarize } from "./summary";

export interface Options {
  files: string[];
  out: string;
  json: boolean;
  predict: boolean;
  points: number;
  help: boolean;
  /** --run: the path of martini_v3.0.0.itp, to write a folder that runs in GROMACS; empty when not asked for */
  forcefield: string;
  /** --trajectory: an atomistic trajectory of the atoms of the structure file; empty when not given */
  trajectory: string;
  /** --temperature: the temperature the trajectory ran at, in K */
  temperature: number;
}

export function parseArgs(argv: readonly string[]): Options {
  const options: Options = { files: [], out: "", json: false, predict: false, points: 960, help: false, forcefield: "", trajectory: "", temperature: 300 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--predict") options.predict = true;
    else if (arg === "--out" || arg === "-o") {
      const value = argv[++i];
      if (!value) throw new Error("--out needs a directory");
      options.out = value;
    } else if (arg === "--run") {
      const value = argv[++i];
      if (!value) throw new Error("--run needs the path of martini_v3.0.0.itp");
      options.forcefield = value;
    } else if (arg === "--trajectory") {
      const value = argv[++i];
      if (!value) throw new Error("--trajectory needs a PDB file with several models or a .gro file with several frames");
      options.trajectory = value;
    } else if (arg === "--temperature") {
      const value = Number(argv[++i]);
      if (!(value > 0)) throw new Error("--temperature needs the temperature of the trajectory in K, a number above 0");
      options.temperature = value;
    } else if (arg === "--points") {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value < 50) throw new Error(`--points needs a number of at least 50, got ${argv[i]}`);
      options.points = value;
    } else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else options.files.push(arg);
  }
  if (options.forcefield && !options.out) throw new Error("--run writes a folder, so it needs --out <dir> as well");
  if (options.trajectory && options.files.length > 1) throw new Error("--trajectory belongs to one structure file: give one file with it");
  return options;
}

const TARGET_NAMES = Object.keys(TARGETS).join(", ").replace(/, ([^,]+)$/, " or $1");

export const USAGE = `barback ${VERSION}: all atoms to Martini 3 beads, and beads back to all atoms

  barback cg <file>...        atoms -> beads: which atoms become which bead, and
                              of which type (barback <file>... is the same)
  barback check <file>...     beads -> atoms, a look only: can the atoms be
                              placed, what was each file read as, what lacks
  barback backmap <file>...   beads -> atoms: place the atoms of a whole system,
                              check them, write the files for GROMACS
  barback <command> --help    the options of one command, with examples
  barback --version

Exit codes
  0   done, and nothing to look at
  1   wrong call, a file that cannot be read, or nothing could be done
      (cg: no molecule in the file; check, backmap: no bead is known)
  2   check, backmap: done, but look before you simulate: a check did not
      pass, beads are left without atoms, or a file gave trouble
`;

export const CG_USAGE = `barback cg <file>... [--out <dir>] [--run <martini_v3.0.0.itp>] [--json]
                     [--trajectory <file>] [--temperature <K>]
                     [--predict] [--points <n>]

Atoms -> Martini 3 beads. Reads PDB, GRO, XYZ, MOL/SDF, MOL2 or ITP and says
which atoms become which bead, what type each bead is and how sure that is. A
molecule with a published Martini 3 model gets that model.
barback <file>... without the word cg does the same.

  --out, -o <dir>   also write <name>_mapping.ndx, <name>_mapping.map,
                    <name>_cg.itp, <name>_cg.gro and <name>_report.pdf
  --run <file>      with --out: also write <name>_martini3_run/, a folder that
                    runs in GROMACS as it is: the molecule in a box of Martini 3
                    water (ions if it is charged), topol.top, the run settings
                    of Martini 3 and run.sh. <file> is martini_v3.0.0.itp, of
                    which only the particle types of the box are copied; it
                    is in github.com/marrink-lab/martini-forcefields under
                    martini_forcefields/regular/v3.0.0/gmx_files
  --trajectory <file>
                    an atomistic trajectory of the same atoms in the same order
                    (a PDB file with several models or a .gro file with several
                    frames): the bond lengths and angles of the beads over it
                    are listed beside those of the model. With --out, also
                    writes <name>_cg_measured.itp: the topology with the mean
                    lengths and angles and RT / sd^2 as force constants, which
                    --run then uses
  --temperature <K> the temperature the trajectory ran at (default 300)
  --json            the whole answer as JSON, and nothing else on stdout
  --predict         work the mapping out even when the molecule has a
                    published model
  --points <n>      points per sphere in the surface calculation
                    (default 960, at least 50)
  --help, -h        this text

Examples
  barback cg public/example/ENAPH.pdb
  barback cg public/example/caffeine.pdb public/example/ATP.pdb --out model/
  barback cg public/example/ibuprofen.pdb --out model/ --run martini_v3.0.0.itp
  cd model/ibuprofen_martini3_run && bash run.sh
  barback cg molecule.pdb --trajectory md.pdb --temperature 310 --out model/

Exit codes
  0   done
  1   wrong call, a file that cannot be read, or no molecule in the file
`;

export const BACKMAP_USAGE = `barback backmap <file>... [--out <dir>] [--target <name>] [--temperature <K>]
                          [--seed <n>] [--json]

${wrap(`Beads -> atoms. Give ${READS}. Water and ions are built in. The atoms are placed on the beads and checked. The terminal gets the molecules, the checks, what topol.top still needs, the GROMACS commands to run next and the verdict as the last line.`).join("\n")}
barback back is the same.

  --out, -o <dir>     write atoms.gro, topol.top, em.mdp, relax.mdp, relax.sh,
                      the .itp files topol.top includes, and report.txt (what
                      the terminal gets)
  --target <name>     ${TARGET_NAMES}: how water and ions are
                      called, and the cut-offs in em.mdp and relax.mdp
                      (default charmm)
  --temperature <K>   temperature of the short run that relax.mdp describes,
                      in K (default 300)
  --seed <n>          a whole number; another one gives another start for the
                      atoms (default 1)
  --json              one JSON object and nothing else on stdout: command,
                      version, verdict, code, settings, inputs, overview,
                      checks, report, open, atoms, left, files, out
  --help, -h          this text

Examples
  barback backmap public/example/back/* --out atoms/
  barback backmap public/example/back/* --target amber --temperature 310 --json

Exit codes
  0   atoms placed, every check passed, no bead left without atoms
  1   wrong call, a file that cannot be read, or no bead is known
  2   atoms placed and, with --out, files written, but look before you
      simulate: a check did not pass, beads are left without atoms, or a file
      gave trouble
`;

export const CHECK_USAGE = `barback check <file>... [--target <name>] [--json]

Beads -> atoms, a look only. Reads the same files as barback backmap and places
nothing: says what each file was read as, which molecules were found, which
beads nobody gave a structure for and which files gave trouble. Fast, for the
first line of a job script.

  --target <name>   ${TARGET_NAMES}: how water and ions are called
                    (default charmm)
  --json            the JSON object of barback backmap --json, with no checks,
                    and nothing else on stdout
  --help, -h        this text

Examples
  barback check public/example/back/*
  barback check public/example/back/* --json

Exit codes
  0   every bead is known and no file gave trouble
  1   wrong call, a file that cannot be read, or no bead is known
  2   atoms can be placed, but beads are left without atoms or a file gave
      trouble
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

export interface CheckOptions {
  files: string[];
  target: Target;
  json: boolean;
  help: boolean;
}

export function parseCheckArgs(argv: readonly string[]): CheckOptions {
  const options: CheckOptions = { files: [], target: "charmm", json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--target") {
      const value = argv[++i];
      if (!value || !(value in TARGETS)) throw new Error(`--target needs one of ${Object.keys(TARGETS).join(", ")}, got ${value}`);
      options.target = value as Target;
    } else if (["--out", "-o", "--temperature", "--seed"].includes(arg)) throw new Error(`${arg} belongs to barback backmap: barback check places nothing and writes nothing`);
    else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

/** How far the placing is, written over the last line of a terminal. */
export const progressLine = (done: number): string => `\rplacing the atoms: ${String(Math.round(100 * done)).padStart(3)} %${done >= 1 ? "\n" : ""}`;

/**
 * `barback backmap`: the atoms of a system of beads. The exit code is 0 when all is well, 2 when there is something to
 * look at before a simulation, and 1 when nothing could be placed.
 */
export function runBack(argv: readonly string[]): { text: string; code: number } {
  const options = parseBackArgs(argv);
  if (options.help || !options.files.length) return { text: BACKMAP_USAGE, code: options.help ? 0 : 1 };
  // A person who watches is told how far it is, on stderr, so that stdout stays what it is
  const { result, text } = placeOn(gather(options.files), options, options.out, process.stderr.isTTY ? (done) => process.stderr.write(progressLine(done)) : undefined);
  return { text: options.json ? JSON.stringify(result, null, 1) : text, code: result.code };
}

/** `barback check`: what the files are and whether the atoms can be placed, without placing any. The exit codes are those of `barback backmap`. */
export function runCheck(argv: readonly string[]): { text: string; code: number } {
  const options = parseCheckArgs(argv);
  if (options.help || !options.files.length) return { text: CHECK_USAGE, code: options.help ? 0 : 1 };
  const { result, text } = lookAt(gather(options.files), options.target);
  return { text: options.json ? JSON.stringify(result, null, 1) : text, code: result.code };
}

/** Colours the marks of the way back for a terminal: ok green, LOOK yellow, NOTHING red. A file and a pipe get the text as it is. */
export function paint(text: string): string {
  return text
    .replace(/^( {2})ok( {4})/gm, "$1\x1b[32mok\x1b[0m$2")
    .replace(/^( {2})LOOK( {2})/gm, "$1\x1b[1;33mLOOK\x1b[0m$2")
    .replace(/^OK:/gm, "\x1b[1;32mOK\x1b[0m:")
    .replace(/^LOOK:/gm, "\x1b[1;33mLOOK\x1b[0m:")
    .replace(/^NOTHING:/gm, "\x1b[1;31mNOTHING\x1b[0m:");
}

/** Runs the command line and returns what should be printed and the exit code. */
export function run(argv: readonly string[]): { text: string; code: number } {
  if (argv[0] === "--version") return { text: `barback ${VERSION}`, code: 0 };
  if (argv[0] === "backmap" || argv[0] === "back") return runBack(argv.slice(1));
  if (argv[0] === "check") return runCheck(argv.slice(1));
  // `barback cg <file>` and `barback <file>` are the same command
  const isNamed = argv[0] === "cg";
  const options = parseArgs(isNamed ? argv.slice(1) : argv);
  if (options.help || !options.files.length) return { text: isNamed ? CG_USAGE : USAGE, code: options.help ? 0 : 1 };
  const parts: string[] = [];
  if (options.forcefield && !existsSync(options.forcefield)) throw new Error(`--run: ${options.forcefield} was not found. Get the file with: curl -LO ${FORCEFIELD_URL}`);
  const forcefield = options.forcefield ? readFileSync(options.forcefield, "utf8") : "";
  for (const file of options.files) {
    const trajectory = options.trajectory ? { text: readFileSync(options.trajectory, "utf8"), filename: options.trajectory, temperature: options.temperature } : undefined;
    const analysis = analyze(readFileSync(file, "utf8"), file, { predict: options.predict, points: options.points, trajectory });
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
      if (m.bonded) {
        writeFileSync(join(options.out, `${stem}_cg_measured.itp`), m.bonded.itp);
        parts.push(`wrote ${stem}_cg_measured.itp to ${options.out}: lengths, angles and force constants from ${m.bonded.frames} frames of ${basename(options.trajectory)} at ${m.bonded.temperature} K`);
      }
      if (!forcefield) return;
      const kit = buildKit({ stem, itp: m.bonded?.itp ?? m.files.itp, gro: m.files.gro, forcefield, version: VERSION });
      for (const entry of kit.files) {
        const path = join(options.out, entry.name);
        mkdirSync(join(path, ".."), { recursive: true });
        writeFileSync(path, entry.text ?? "");
      }
      const ions = kit.ions ? `, ${kit.ions.count} ${kit.ions.name}` : "";
      parts.push(`wrote ${kit.folder}/ to ${options.out}: 1 ${kit.molecule} in ${kit.water} water beads${ions}, a box of ${kit.box.toFixed(1)} nm${m.bonded ? ", with the measured topology" : ""}. Run it: cd ${join(options.out, kit.folder)} && bash run.sh`);
    });
  }
  return { text: parts.join("\n"), code: 0 };
}

/* c8 ignore start */
if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  try {
    const { text, code } = run(process.argv.slice(2));
    // Colour only where a person reads it: https://no-color.org
    const isPainted = process.stdout.isTTY && !process.env.NO_COLOR && !process.argv.includes("--json");
    process.stdout.write(`${isPainted ? paint(text) : text}\n`);
    process.exit(code);
  } catch (e) {
    process.stderr.write(`barback: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
}
/* c8 ignore stop */
