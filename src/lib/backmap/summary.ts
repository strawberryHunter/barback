/**
 * What was found in the files and what was built, in words: the check list the page shows and the lines the command
 * line prints. Lengths are nm.
 */
import { LIMITS, type Breakdown, type Flagged, type Report } from "./check";
import type { Sorted } from "./inputs";
import type { Built, Overview } from "./job";

export interface CheckLine {
  /** what was looked at */
  what: string;
  /** what was found, with its unit */
  found: string;
  ok: boolean;
  /** what to do when it is not */
  advice: string;
}

/** The limits a line is judged by, nm: they are kept with the checks. */
export { LIMITS };

const nm = (x: number) => `${x.toFixed(3)} nm`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const listed = (items: readonly string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** The six things that are checked after the atoms are placed. */
export function checkLines(report: Report): CheckLine[] {
  const { beads, bonds, hands, doubles, threaded, closest } = report;
  return [
    {
      what: "Atoms sit where their bead is",
      found: `${nm(beads.mean)} between a bead and the middle of its atoms (root mean square over ${beads.count} beads, most ${nm(beads.most)})`,
      ok: beads.mean <= LIMITS.beadOff,
      advice: "The atoms do not follow the beads: check that the map belongs to this bead model.",
    },
    {
      what: "Bond lengths are those of the structure you gave",
      found: `${nm(bonds.mean)} off (root mean square over ${bonds.count} bonds, most ${nm(bonds.most)})`,
      ok: bonds.mean <= LIMITS.bondOff,
      advice: "Bonds are stretched: the beads are further apart than the molecule can reach.",
    },
    {
      what: "Handedness is kept",
      found: hands.count ? `${hands.wrong} of ${hands.count} centres with four different neighbours have the wrong hand` : "no centre with four different neighbours",
      ok: hands.wrong === 0,
      advice: "A mirrored centre is another molecule: do not run this structure.",
    },
    {
      what: "Double bonds keep their side",
      found: doubles.count ? `${doubles.wrong} of ${doubles.count} bonds that cannot turn went from cis to trans or back` : "no bond that cannot turn",
      ok: doubles.wrong === 0,
      advice: "A turned double bond is another molecule: do not run this structure.",
    },
    {
      what: "No bond runs through a ring",
      found: `${threaded.bonds} bonds through ${threaded.rings} rings`,
      ok: threaded.bonds === 0,
      advice: "A minimization cannot pull a bond out of a ring: build again with another seed.",
    },
    {
      what: "Atoms are not on top of each other",
      found: closest ? `the two closest atoms that are more than three bonds apart are ${nm(closest.distance)} from each other` : "no two atoms more than three bonds apart are closer than 0.400 nm",
      ok: !closest || closest.distance >= LIMITS.closest,
      advice: "Minimize with care, in small steps, or build again with another seed.",
    },
  ];
}

/** What a molecule of the list is called: "IBP 3", or "SOL 13 to 16" for the four waters of one bead. */
export function calledAs({ name, number, holds }: Pick<Flagged, "name" | "number" | "holds">): string {
  return holds > 1 ? `${name} ${number} to ${number + holds - 1}` : `${name} ${number}`;
}

/** Where a molecule is in atoms.gro: its residues as the file counts them, and its first atom, counted from 1. */
export function foundAt({ residues: [from, to], atom }: Pick<Flagged, "residues" | "atom">): string {
  return `${from === to ? `residue ${from}` : `residues ${from} to ${to}`}, from atom ${atom}`;
}

/** What is wrong with a molecule that needs a look, the gravest first. Lengths are nm. */
export function wrongWith({ hands, doubles, threaded, closest, beads, bonds }: Flagged): string {
  return [
    ...(hands ? [`${count(hands, "centre")} with the wrong hand`] : []),
    ...(doubles ? [`${count(doubles, "double bond")} turned over`] : []),
    ...(threaded ? [`${count(threaded, "bond")} through a ring`] : []),
    ...(closest !== undefined ? [`an atom ${nm(closest)} from another`] : []),
    ...(beads !== undefined ? [`its beads ${nm(beads)} off`] : []),
    ...(bonds !== undefined ? [`its bonds ${nm(bonds)} off`] : []),
  ].join(", ");
}

/** How many molecules that need a look a terminal lists; the page and the JSON answer hold up to FLAGGED_KEPT. */
export const FLAGGED_TOLD = 10;

/**
 * The checks by molecule for a terminal: a row for each name, what the columns are, and the molecules to look at, the
 * worst first. A dash stands where there is nothing to check: an ion has no bond, hexane no centre.
 */
export function moleculeLines({ kinds, flagged, flaggedInAll }: Breakdown, told = FLAGGED_TOLD): string[] {
  if (kinds.length === 0) return [];
  const of = ({ wrong, count: all }: { wrong: number; count: number }) => (all > 0 ? `${wrong}/${all}` : "-");
  const rows = kinds.map((k) => [k.name, String(k.molecules), k.beads.count > 0 ? k.beads.mean.toFixed(3) : "-", k.bonds.count > 0 ? k.bonds.mean.toFixed(3) : "-", of(k.hands), of(k.doubles), String(k.threaded.molecules), k.closest === null ? "-" : k.closest.toFixed(3), String(k.flagged)]);
  const lines = [
    "The same checks, molecule by molecule",
    ...table([["name", "count", "beads", "bonds", "hands", "doubles", "threaded", "closest", "to look at"], ...rows], [false, true, true, true, true, true, true, true, true]),
    ...wrap("beads, bonds: root mean square off, nm. hands, doubles: wrong/all. threaded: molecules with a part in a bond through a ring. closest: nm to the nearest atom of another molecule, or of its own more than three bonds away.", "  "),
  ];
  if (flaggedInAll === 0) return lines;
  lines.push("", flaggedInAll === 1 ? "1 molecule to look at" : `${flaggedInAll} molecules to look at, the worst first`);
  for (const one of flagged.slice(0, told)) lines.push(...wrap(`${calledAs(one)} (${foundAt(one)}): ${wrongWith(one)}`, "  ", "    "));
  if (flaggedInAll > told) lines.push(`  and ${flaggedInAll - told} more`);
  return lines;
}

/** Columns of a terminal: no line of `tell` is longer, unless one word is. */
const WIDE = 80;

/**
 * Breaks a sentence at its spaces so that it fits a terminal. The first line starts with `first`, the others with
 * `next`, which is as many spaces when it is not given. A word that is too long stays whole.
 */
export function wrap(text: string, first = "", next = " ".repeat(first.length)): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter((one) => one !== "")) {
    const start = lines.length === 0 ? first : next;
    if (line !== "" && start.length + line.length + 1 + word.length > WIDE) {
      lines.push(start + line);
      line = word;
    } else line = line === "" ? word : `${line} ${word}`;
  }
  if (line !== "") lines.push((lines.length === 0 ? first : next) + line);
  return lines;
}

/** Rows as columns of one width, two spaces apart and two spaces in. `right` says which columns hold numbers; the last column is not filled up. */
export function table(rows: readonly (readonly string[])[], right: readonly boolean[] = []): string[] {
  if (rows.length === 0) return [];
  const wide = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
  return rows.map((row) => `  ${row.map((cell, c) => (right[c] ? cell.padStart(wide[c]) : c === row.length - 1 ? cell : cell.padEnd(wide[c]))).join("  ")}`);
}

/** What a file was read as, in a few words. */
export function takenAs(sorted: Sorted): string {
  if (sorted.is === "beads") return `structure of beads, ${count(sorted.structure.atoms.length, "bead")}`;
  if (sorted.is === "atoms") return `structure with all atoms, ${count(sorted.molecule.atoms.length, "atom")}`;
  if (sorted.is === "map") return `map from atoms to beads, ${count(sorted.map.beads.length, "bead")}`;
  if (sorted.is === "ignored") return "not used";
  const { molecules, hasDefaults, isSystem } = sorted.parts;
  const holds = [...(hasDefaults ? ["the force field"] : []), ...molecules.slice(0, 6), ...(molecules.length > 6 ? [`${molecules.length - 6} more`] : [])];
  return `topology${isSystem ? " of a whole system" : ""}${holds.length > 0 ? ` with ${listed(holds)}` : ""}`;
}

/** What the files hold: a line on the beads, then the molecules, the beads nobody knows and the files that gave trouble, a table each. */
export function overviewLines({ beads, rows, unknown, troubles, known, left, atoms }: Overview): string[] {
  const lines = beads ? wrap(`${beads.file}: ${count(beads.count, "bead")}, ${known} get atoms (${count(atoms, "atom")}), ${left} left without`, "", "  ") : ["No structure of beads was given: a .gro file is needed."];
  const shown = rows.filter((r) => r.molecules > 0 || !r.isBuiltIn);
  if (shown.length > 0) {
    // Without beads nobody knows how many there are
    lines.push("", "Molecules", ...table([["name", "count", "atoms each", "from"], ...shown.map((r) => [r.name, beads ? String(r.molecules) : "-", String(r.atoms), r.isBuiltIn ? "built in" : r.files.join(", ")])], [false, true, true]));
    for (const row of shown) for (const note of row.notes) lines.push(...wrap(`${row.name}: ${note}`, "  ", "    "));
  }
  // Eight names say which residue it is; a polymer has dozens
  if (unknown.length > 0) lines.push("", "Beads nobody gave a structure for: they get no atoms", ...table([["residue", "count", "beads each", "names"], ...unknown.map((u) => [u.residue, String(u.count), String(u.beads.length), `${u.beads.slice(0, 8).join(" ")}${u.beads.length > 8 ? " ..." : ""}`])], [false, true, true]));
  if (troubles.length > 0) {
    lines.push("", "Files that gave trouble");
    for (const t of troubles) lines.push(...wrap(`${t.file}: ${t.why}`, "  ", "    "));
  }
  return lines;
}

/**
 * "nothing": no atoms can be placed. "look": atoms are placed (or, when `built` is null, can be placed), but a check
 * did not pass, a molecule is over a limit by itself, beads are left without atoms or a file gave trouble. "ok"
 * otherwise. What the topology still needs does not count: GROMACS refuses an unfinished topology by itself.
 */
export type Verdict = "ok" | "look" | "nothing";

/** The one verdict of the page, the command line and the MCP server. Give `built` as null to judge the files alone, before anything is placed. */
export function verdict(overview: Overview, built: Built | null): Verdict {
  if (overview.known === 0) return "nothing";
  if (overview.left > 0 || overview.troubles.length > 0) return "look";
  // A molecule over a limit asks for a look even when the numbers of the whole system pass: a mean hides the one
  return built && (checkLines(built.report).some((line) => !line.ok) || built.molecules.flaggedInAll > 0) ? "look" : "ok";
}

/** What a command ends with, so that a job script can stop: 1 is also what a wrong call or a file that cannot be read ends with. */
export const EXIT: Record<Verdict, number> = { ok: 0, look: 2, nothing: 1 };

/** The verdict as one line that starts with OK, LOOK or NOTHING. */
export function verdictLine(overview: Overview, built: Built | null): string {
  const { beads, known, left, troubles, atoms } = overview;
  const is = verdict(overview, built);
  if (is === "nothing") return `NOTHING: no atoms can be placed, ${beads ? `no bead of ${beads.file} is known` : "no structure of beads was given"}.`;
  const checks = built ? checkLines(built.report) : [];
  if (is === "ok") return built ? `OK: ${count(built.atoms, "atom")} placed on ${count(known, "bead")}, all ${count(checks.length, "check")} passed.` : `OK: atoms can be placed on all ${count(known, "bead")} (${count(atoms, "atom")}).`;
  const failed = checks.filter((line) => !line.ok).length;
  const why = [
    ...(failed > 0 ? [`${failed} of ${count(checks.length, "check")} did not pass`] : []),
    ...(built && built.molecules.flaggedInAll > 0 ? [`${count(built.molecules.flaggedInAll, "molecule")} ${built.molecules.flaggedInAll === 1 ? "needs" : "need"} a look`] : []),
    ...(left > 0 ? [`${count(left, "bead")} ${left === 1 ? "is" : "are"} left without atoms`] : []),
    ...(troubles.length > 0 ? [`${count(troubles.length, "file")} gave trouble`] : []),
  ];
  return `LOOK: ${built ? `${count(built.atoms, "atom")} placed on ${count(known, "bead")}` : `atoms can be placed on ${known} of ${count(beads?.count ?? known, "bead")}`}, but ${listed(why)}.`;
}

/** The commands of relax.sh as they stand in the file: what to run in the folder of the files. */
export function nextCommands(files: Readonly<Record<string, string>>): string[] {
  return (files["relax.sh"] ?? "").split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#") && line !== "set -e");
}

/** The account in its parts, each a list of lines, so that a page or a command can put its own lines between them. */
export interface Account {
  /** what the files hold: `overviewLines` */
  found: string[];
  /** the checks of the placed atoms, a row each, with the advice where one did not pass; empty when nothing is placed */
  checks: string[];
  /** the same checks by molecule: `moleculeLines`; empty when nothing is placed */
  molecules: string[];
  /** what topol.top still needs */
  needs: string[];
  /** the commands to run in the folder of the files */
  next: string[];
  /** `verdictLine` */
  verdict: string;
}

export function account(overview: Overview, built: Built | null): Account {
  const parts: Account = { found: overviewLines(overview), checks: [], molecules: [], needs: [], next: [], verdict: verdictLine(overview, built) };
  if (!built) return parts;
  const checks = checkLines(built.report);
  parts.checks.push(`Checks of the ${count(built.atoms, "atom")} that were placed`);
  for (const { what, found, ok, advice } of checks) {
    parts.checks.push(`  ${ok ? "ok  " : "LOOK"}  ${what}`, ...wrap(found, "        "));
    if (!ok) parts.checks.push(...wrap(advice, "        > ", "          "));
  }
  parts.molecules.push(...moleculeLines(built.molecules));
  if (built.open.length > 0) {
    parts.needs.push("topol.top still needs");
    for (const sentence of built.open) parts.needs.push(...wrap(sentence, "  - ", "    "));
  }
  const commands = nextCommands(built.files);
  if (commands.length > 0) {
    const first = [...(checks.some((line) => !line.ok) || built.molecules.flaggedInAll > 0 ? ["what is marked LOOK is dealt with"] : []), ...(built.open.length > 0 ? ["topol.top is complete"] : [])];
    parts.next.push(...wrap(`Next, in the folder of the files${first.length > 0 ? `, once ${listed(first)}` : ""}`), ...commands.map((command) => `  ${command}`), `  (sh relax.sh runs these ${count(commands.length, "line")})`);
  }
  return parts;
}

/**
 * The whole account for a terminal: what was found, the checks of what was placed, the same checks by molecule, what
 * the topology still needs, the commands to run next, and the verdict as the last line. With `built` null it is the
 * account of the files alone.
 */
export function tell(overview: Overview, built: Built | null): string {
  const { found, checks, molecules, needs, next, verdict: last } = account(overview, built);
  return [found, checks, molecules, needs, next, [last]].filter((part) => part.length > 0).map((part) => part.join("\n")).join("\n\n");
}
