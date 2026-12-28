/** What the page of the way back decides before it draws anything: which files it holds, where a dropped file belongs, what the examples are. */
import { LIMITS, type KindChecks } from "./backmap/check";
import type { Given } from "./backmap/inputs";
import type { Overview } from "./backmap/job";

/** The extensions the way back reads, as a file picker wants them. */
export const BACK_ACCEPT = ".gro,.pdb,.ent,.mol2,.sdf,.mol,.map,.itp,.top";

/** A new file takes the place of an older one of the same name; the rest stay in the order they came. */
export function withFiles(before: readonly Given[], added: readonly Given[]): Given[] {
  const names = new Set(added.map(({ name }) => name));
  return [...before.filter(({ name }) => !names.has(name)), ...added.filter(({ name }, i) => added.findIndex((other) => other.name === name) === i)];
}

/** Whether files that were dropped anywhere on the page are meant for the way back: only that way reads a .map file. */
export function meantForBack(names: readonly string[]): boolean {
  return names.some((name) => /\.map$/i.test(name));
}

export interface BackExample {
  key: string;
  name: string;
  what: string;
  /** paths under the folder of examples */
  files: string[];
}

export const BACK_EXAMPLES: BackExample[] = [
  { key: "melt", name: "Polystyrene melt", what: "40 chains, 1,160 beads become 5,440 atoms", files: ["back/polystyrene-melt.gro", "back/polystyrene8.pdb", "back/polystyrene8.map"] },
  { key: "drug", name: "Ibuprofen in water", what: "mapped by Barback, 300 beads become 3,132 atoms", files: ["back-drug/ibuprofen-in-water.gro", "back-drug/ibuprofen.pdb", "back-drug/ibuprofen.map"] },
  {
    key: "mix",
    name: "Ibuprofen and caffeine in water",
    what: "two kinds, 469 beads become 4,836 atoms",
    files: ["back-mix/ibuprofen-caffeine-in-water.gro", "back-mix/ibuprofen.pdb", "back-mix/ibuprofen.map", "back-mix/caffeine.pdb", "back-mix/caffeine.map"],
  },
];

export type Role = { kind: "beads"; says: string } | { kind: "molecule"; says: string } | { kind: "trouble"; says: string } | { kind: "unused"; says: string };

/** What a file was taken as, in a few words, for the chip that carries its name. */
export function roleOf(name: string, overview: Overview | null): Role {
  if (!overview) return { kind: "unused", says: "being read" };
  const trouble = overview.troubles.find(({ file }) => file === name);
  if (trouble) return { kind: "trouble", says: trouble.why };
  if (overview.beads?.file === name) return { kind: "beads", says: `${overview.beads.count.toLocaleString("en-US")} beads` };
  const rows = overview.rows.filter(({ files }) => files.includes(name));
  if (rows.length) return { kind: "molecule", says: rows.map((row) => row.name).join(", ") };
  return { kind: "unused", says: "not used" };
}

/** The two places files are put on the way back: the beads of the system, and the atoms of its molecules with their maps. */
export type Slot = "cg" | "aa";

/**
 * Where a file is listed: by what it was read as. A file that was read as nothing, or not read yet, stays where it
 * was put, and under the atoms when nobody said where.
 */
export function slotOf(role: Role, put: Slot | undefined): Slot {
  if (role.kind === "beads") return "cg";
  if (role.kind === "molecule") return "aa";
  return put ?? "aa";
}

/** Whether a file was put in one place and read as something that belongs in the other. */
export function wasMoved(role: Role, put: Slot | undefined): boolean {
  return put !== undefined && (role.kind === "beads" || role.kind === "molecule") && slotOf(role, put) !== put;
}

/** A count with its noun, the way a person writes it: 1 bead, 1,160 beads. */
export function counted(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** The first lines of a long file and how many lines were left out, so a file of a million atoms does not freeze the page. */
export function headOf(text: string, lines: number): { head: string; more: number } {
  let at = 0;
  for (let i = 0; i < lines; i++) {
    const next = text.indexOf("\n", at);
    if (next < 0) return { head: text, more: 0 };
    at = next + 1;
  }
  if (at >= text.length) return { head: text, more: 0 };
  let more = 0;
  for (let i = text.indexOf("\n", at); i >= 0; i = text.indexOf("\n", i + 1)) more++;
  if (!text.endsWith("\n")) more++;
  return { head: text.slice(0, at), more };
}

/** One row of the table by molecule as the page writes it. A dash stands where there is nothing to check. Lengths are nm. */
export interface KindCells {
  name: string;
  count: string;
  /** root mean square, and the largest one */
  beads: string;
  beadsMost: string;
  bonds: string;
  bondsMost: string;
  hands: string;
  doubles: string;
  /** molecules with a part in a bond through a ring */
  threaded: string;
  closest: string;
  /** how many of them need a look */
  look: number;
  /** the cells whose number, taken over all molecules of the name, is over the limit the whole system is judged by */
  over: { beads: boolean; bonds: boolean; hands: boolean; doubles: boolean; threaded: boolean; closest: boolean };
}

export function kindCells({ name, molecules, beads, bonds, hands, doubles, threaded, closest, flagged }: KindChecks): KindCells {
  const none = "\u2013";
  const of = ({ wrong, count }: { wrong: number; count: number }) => (count > 0 ? `${wrong.toLocaleString("en-US")} of ${count.toLocaleString("en-US")}` : none);
  return {
    name,
    count: molecules.toLocaleString("en-US"),
    beads: beads.count > 0 ? beads.mean.toFixed(3) : none,
    beadsMost: beads.count > 0 ? `most ${beads.most.toFixed(3)}` : "",
    bonds: bonds.count > 0 ? bonds.mean.toFixed(3) : none,
    bondsMost: bonds.count > 0 ? `most ${bonds.most.toFixed(3)}` : "",
    hands: of(hands),
    doubles: of(doubles),
    threaded: threaded.molecules.toLocaleString("en-US"),
    closest: closest === null ? none : closest.toFixed(3),
    look: flagged,
    over: {
      beads: beads.count > 0 && beads.mean > LIMITS.beadOff,
      bonds: bonds.count > 0 && bonds.mean > LIMITS.bondOff,
      hands: hands.wrong > 0,
      doubles: doubles.wrong > 0,
      threaded: threaded.molecules > 0,
      closest: closest !== null && closest < LIMITS.closest,
    },
  };
}
