/** What the page says when files could not be opened: which ones, why, and what to do about it. */

/** how many files are kept open at a time */
export const MAX_OPEN = 50;

export interface Refused {
  name: string;
  why: string;
}

const ADVICE = "Barback reads PDB, GRO, ITP, SDF, MOL2 and XYZ files with at least one whole molecule.";
const sentence = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);

/** One file that was not opened. */
export const refusedOne = ({ name, why }: Refused): string => `${name} was not opened: ${sentence(why)} ${ADVICE}`;

/** The account of a batch: null when all of it was opened. */
export function refusedOf(given: number, refused: readonly Refused[]): string | null {
  const left = Math.max(0, given - MAX_OPEN);
  const parts: string[] = [];
  if (left) parts.push(`${MAX_OPEN} files can be open at a time: the last ${left} of ${given} were not read.`);
  if (given === 1 && refused.length) return refusedOne(refused[0]);
  if (refused.length) parts.push(`${refused.length} of ${given - left} files ${refused.length === 1 ? "was" : "were"} not opened. ${refused.map((r) => `${r.name}: ${sentence(r.why)}`).join(" ")} ${ADVICE}`);
  return parts.length ? parts.join(" ") : null;
}
