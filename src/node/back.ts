/**
 * Beads back to atoms for the command line and the MCP server. Both read, look, place, judge and write through here,
 * and every word comes from ../lib/backmap/summary, which the page uses as well: the three cannot say different things.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Breakdown, Report } from "../lib/backmap/check";
import { READS, sortOut, type Given } from "../lib/backmap/inputs";
import { finish, look, settle, TARGETS, type Overview, type Target } from "../lib/backmap/job";
import { account, checkLines, EXIT, table, takenAs, verdict, wrap, type Account, type CheckLine, type Verdict } from "../lib/backmap/summary";

/** The version in package.json, which the build puts in. */
export const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";

export interface Settings {
  target: Target;
  /** K */
  temperature: number;
  /** another whole number gives another start for the atoms */
  seed: number;
}

/** The answer as one object: what `--json` prints and what the MCP tools hand over. Every key is always there. */
export interface BackResult {
  command: "backmap" | "check";
  version: string;
  verdict: Verdict;
  /** what the command line ends with: 0 for ok, 2 for look, 1 for nothing */
  code: number;
  /** the temperature is K; it and the seed are null for `check`, which places nothing */
  settings: { target: Target; temperatureK: number | null; seed: number | null };
  /** what each file was read as */
  inputs: { file: string; as: string }[];
  overview: Overview;
  /** the checks of the placed atoms, in words; empty when nothing was placed */
  checks: CheckLine[];
  /** the numbers behind the checks, nm; null when nothing was placed */
  report: Report | null;
  /** the same checks by molecule, nm: a row for each name and the molecules that need a look; null when nothing was placed */
  molecules: Breakdown | null;
  /** what topol.top still needs, a sentence each */
  open: string[];
  /** atoms that were placed; `overview.atoms` says how many there will be */
  atoms: number;
  /** beads without atoms */
  left: number;
  /** names of the files that were made; with a folder they are written there, report.txt among them */
  files: string[];
  /** the folder the files were written to; null when none was written */
  out: string | null;
}

export interface Outcome {
  result: BackResult;
  /** the account for a terminal */
  text: string;
  /** the files that were made, by name; empty when nothing was placed */
  files: Record<string, string>;
}

/**
 * The files by name and text: those handed over as text, then those read from `paths`. Files are told apart by their
 * names, so a name with a folder in it and two files of one name are refused.
 */
export function gather(paths: readonly string[], texts: readonly Given[] = []): Given[] {
  const given: Given[] = texts.map(({ name, text }) => {
    if (name === "" || /[\\/]/.test(name)) throw new Error(`"${name}" is no name of a file: give the name alone, such as system.gro, without a folder`);
    return { name, text };
  });
  for (const path of paths) {
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (error) {
      throw new Error(`${path} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
    }
    given.push({ name: basename(path), text });
  }
  if (given.length === 0) throw new Error(`no file was given: give ${READS}`);
  const twice = given.find(({ name }, k) => given.findIndex((other) => other.name === name) !== k);
  if (twice) throw new Error(`two files are called ${twice.name}: files are told apart by their names, so give each name once`);
  return given;
}

/**
 * The account for a terminal: which Barback and for which force field, what each file was read as, then the parts of
 * `account` with `said`, the lines of the command itself, before the commands to run next. The verdict is the last line.
 */
function textOf(what: string, target: Target, inputs: BackResult["inputs"], { found, checks, molecules, needs, next, verdict: last }: Account, said: string[]): string {
  const head = [`Barback ${VERSION}, beads to atoms${what}`, ...wrap(`Target ${target}, ${TARGETS[target].label}. ${TARGETS[target].says}`)];
  const read = ["Files", ...table([["file", "read as"], ...inputs.map(({ file, as }) => [file, as])])];
  return [head, read, found, checks, molecules, needs, said, next, [last]].filter((part) => part.length > 0).map((part) => part.join("\n")).join("\n\n");
}

const inputsOf = (given: readonly Given[]): BackResult["inputs"] => given.map((one) => ({ file: one.name, as: takenAs(sortOut(one)) }));

/** `barback check`: reads the files and says whether the atoms can be placed, without placing any. */
export function lookAt(given: readonly Given[], target: Target): Outcome {
  const { overview } = look(given, target);
  const is = verdict(overview, null);
  const inputs = inputsOf(given);
  const result: BackResult = { command: "check", version: VERSION, verdict: is, code: EXIT[is], settings: { target, temperatureK: null, seed: null }, inputs, overview, checks: [], report: null, molecules: null, open: [], atoms: 0, left: overview.left, files: [], out: null };
  const said = is === "nothing" ? [] : wrap("Nothing was placed: barback backmap <these files> --out <dir> places the atoms.", "", "  ");
  return { result, text: textOf(", a look at the files only", target, inputs, account(overview, null), said), files: {} };
}

/**
 * `barback backmap`: places the atoms, checks them and, when `out` names a folder, writes the files there with
 * report.txt, the account itself. `progress` hears how much of the placing is done, from 0 to 1.
 */
export function placeOn(given: readonly Given[], { target, temperature, seed }: Settings, out = "", progress?: (done: number) => void): Outcome {
  const { overview, ready } = look(given, target);
  const built = ready ? finish(ready, settle(ready, seed, progress), target, temperature) : null;
  const is = verdict(overview, built);
  const inputs = inputsOf(given);
  const names = built ? [...Object.keys(built.files), ...(out ? ["report.txt"] : [])] : [];
  const said = !built ? [] : out ? [`Wrote ${names.length} files to ${out}`, ...wrap(names.join(", "), "  ")] : ["No files written: add --out <dir>"];
  // Without a folder there is nowhere to run the commands
  const parts = account(overview, built);
  const text = textOf(`. Temperature ${temperature} K, seed ${seed}`, target, inputs, out ? parts : { ...parts, next: [] }, said);
  const files: Record<string, string> = built ? { ...built.files, ...(out ? { "report.txt": `${text}\n` } : {}) } : {};
  if (built && out) {
    mkdirSync(out, { recursive: true });
    for (const name of names) writeFileSync(join(out, basename(name)), files[name]);
  }
  const result: BackResult = {
    command: "backmap",
    version: VERSION,
    verdict: is,
    code: EXIT[is],
    settings: { target, temperatureK: temperature, seed },
    inputs,
    overview,
    checks: built ? checkLines(built.report) : [],
    report: built ? built.report : null,
    molecules: built ? built.molecules : null,
    open: built ? built.open : [],
    atoms: built ? built.atoms : 0,
    left: overview.left,
    files: names,
    out: built && out ? out : null,
  };
  return { result, text, files };
}
