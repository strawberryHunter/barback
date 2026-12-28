/**
 * What was found in the files and what was built, in words: the check list the page shows and the lines the command
 * line prints. Lengths are nm.
 */
import type { Report } from "./check";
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

/**
 * The limits a line is judged by, nm. They are Barback's own and say when to look, not that a structure is right:
 * a bead of Martini 3 is about 0.4 nm across, a bond is about 0.1 nm long, and atoms closer than 0.1 nm push each
 * other apart so hard that a minimization may not get away from it.
 */
export const LIMITS = { beadOff: 0.05, bondOff: 0.01, closest: 0.1 };

const nm = (x: number) => `${x.toFixed(3)} nm`;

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

/** What the files hold, a line each. */
export function overviewLines({ beads, rows, unknown, troubles, known, left, atoms }: Overview): string[] {
  const lines: string[] = [];
  lines.push(beads ? `${beads.file}: ${beads.count} beads` : "No structure of beads was given: a .gro file is needed.");
  const wide = Math.max(4, ...rows.map((r) => r.name.length));
  for (const row of rows.filter((r) => r.molecules > 0 || !r.isBuiltIn))
    lines.push(`  ${row.name.padEnd(wide)}  ${String(row.molecules).padStart(6)} x ${row.atoms} atoms  ${row.isBuiltIn ? "built in" : row.files.join(", ")}${row.notes.length ? `  (${row.notes.join(" ")})` : ""}`);
  for (const u of unknown) lines.push(`  not known: ${u.count} x residue ${u.residue} with the beads ${u.beads.join(" ")}`);
  for (const t of troubles) lines.push(`  ${t.file}: ${t.why}`);
  if (beads) lines.push(`${known} beads get atoms (${atoms} atoms), ${left} beads are left without`);
  return lines;
}

/** The whole account for a terminal: what was found, what was placed, the checks, and what is still to do. */
export function tell(overview: Overview, built: Built | null): string {
  const lines = overviewLines(overview);
  if (!built) return [...lines, "Nothing was placed: no bead of the structure is known."].join("\n");
  lines.push(`${built.atoms} atoms placed`);
  for (const line of checkLines(built.report)) lines.push(`  ${line.ok ? "ok   " : "LOOK "} ${line.what}: ${line.found}${line.ok ? "" : `. ${line.advice}`}`);
  for (const sentence of built.open) lines.push(`  to do in topol.top: ${sentence}`);
  return lines.join("\n");
}
