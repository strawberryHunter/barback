/**
 * The test molecules of the way back, written out for another tool and read back from it, so that its atoms are judged
 * by the same checks as Barback's own. Nothing here runs the other tool: scripts/run_backward.py does that.
 * Lengths are nm.
 */
import { check } from "../../src/lib/backmap/check";
import type { Kind } from "../../src/lib/backmap/place";
import { beadsAt, type Known } from "./molecules";
import type { Row } from "./truth";

/** The side of the box the test molecules are put in, and its middle, nm: as in truth.ts. */
export const BOX: [number, number, number] = [20, 20, 20];
export const MIDDLE = 10;

/** A residue name of at most four letters for the k-th test molecule: three of its name and its number. */
export function codeOf(name: string, k: number): string {
  if (k < 0 || k > 8) throw new Error(`${name}: a code holds one digit, and this is test molecule ${k + 1}`);
  return `${name.slice(0, 3).toUpperCase()}${k + 1}`;
}

/** The names the atoms and beads carry in the files for the other tool: the element and the place in the molecule, B and the place. */
export const atomName = (element: string, i: number) => `${element}${i + 1}`;
export const beadName = (i: number) => `B${i + 1}`;

/**
 * The map of a test molecule in the form Backward reads: the whole molecule as one residue called `code`. Each atom
 * is put between its own bead and the ones beside it, the way the maps that come with Backward do it ("GL1 GL1 PO4"):
 * an atom bonded to an atom of another bead leans one third towards that bead, an atom two bonds from one leans a
 * quarter, any other sits on its own bead. A hydrogen goes where its heavy atom goes. The rule is the same for every
 * molecule. No line about hands or double bonds is added: those are written by hand for Backward, and the test is
 * what comes out of the beads alone.
 */
export function backwardMap({ molecule, beads }: Pick<Kind, "molecule" | "beads">, code: string, target: string): string {
  const homes: number[][] = molecule.atoms.map(() => []);
  beads.forEach((bead, b) => bead.atoms.forEach((a) => homes[a].push(b)));
  const alone = homes.findIndex((home) => home.length === 0);
  if (alone >= 0) throw new Error(`${code}: atom ${alone + 1} (${molecule.atoms[alone].element}) is in no bead, so the other tool could not place it`);
  const heavy = (i: number) => molecule.atoms[i].element !== "H";
  const beside: number[][] = molecule.atoms.map(() => []);
  for (const [i, j] of molecule.bonds) {
    if (heavy(j)) beside[i].push(j);
    if (heavy(i)) beside[j].push(i);
  }
  const lean = (i: number): number[] => {
    const seat = heavy(i) ? i : (beside[i][0] ?? i);
    const own = homes[seat];
    const others = (from: number[]) => [...new Set(from.flatMap((a) => beside[a]).flatMap((a) => homes[a]))].filter((b) => !own.includes(b)).sort((a, b) => a - b);
    const near = others([seat]);
    const far = near.length ? [] : others(beside[seat]);
    const times = near.length ? 2 : far.length ? 3 : 1;
    return [...Array.from({ length: times }, () => own).flat(), ...near, ...far];
  };
  const rows = molecule.atoms.map(({ element }, i) => `${String(i + 1).padStart(5)} ${atomName(element, i).padEnd(6)} ${lean(i).map(beadName).join(" ")}`);
  return `[ molecule ]\n${code}\n\n[ martini ]\n${beads.map((_, b) => beadName(b)).join(" ")}\n\n[ mapping ]\n${target}\n\n[ atoms ]\n${rows.join("\n")}\n`;
}

const column = (v: number) => v.toFixed(3).padStart(8);

/** The beads of a test molecule whose atoms are at `answer`, as a .gro file with the molecule in the middle of the box. */
export function beadGro(kind: Pick<Kind, "beads">, code: string, answer: Float64Array): string {
  const at = beadsAt(kind, answer, MIDDLE);
  const rows = kind.beads.map((_, b) => `${"1".padStart(5)}${code.padEnd(5)}${beadName(b).padStart(5)}${String(b + 1).padStart(5)}${column(at[3 * b])}${column(at[3 * b + 1])}${column(at[3 * b + 2])}`);
  return `${code} as beads\n${String(kind.beads.length).padStart(5)}\n${rows.join("\n")}\n${BOX.map((v) => v.toFixed(5).padStart(10)).join("")}\n`;
}

/** The atoms of a .gro file in its order: the name and the place (nm) of each. Fails on a file that is cut short. */
export function readGro(text: string): { names: string[]; positions: Float64Array } {
  const lines = text.split("\n");
  const count = Number(lines[1]?.trim());
  if (!Number.isInteger(count) || count <= 0) throw new Error(`a .gro file gives the number of its atoms in its second line, and this one says "${lines[1]}"`);
  if (lines.length < count + 3) throw new Error(`the .gro file announces ${count} atoms and holds ${Math.max(0, lines.length - 3)} lines of them`);
  const names: string[] = [];
  const positions = new Float64Array(3 * count);
  for (let i = 0; i < count; i++) {
    const line = lines[2 + i];
    names.push(line.slice(10, 15).trim());
    for (let axis = 0; axis < 3; axis++) {
      const value = Number(line.slice(20 + 8 * axis, 28 + 8 * axis));
      if (!Number.isFinite(value)) throw new Error(`atom ${i + 1} of the .gro file has no place along axis ${axis + 1}: "${line}"`);
      positions[3 * i + axis] = value;
    }
  }
  return { names, positions };
}

/** What truth.ts counts for a test molecule, without the time. */
export type Tally = Omit<Row, "time">;

/**
 * The atoms another tool gave for some shapes of a test molecule, judged as Barback's own are in truth.ts: how far the
 * heavy atoms are from the answer, the largest error of a bond length, hands, double bonds and bonds through rings.
 * `placed[k]` holds the atoms for `answers[k]`, in the order of the molecule, in the box of beadGro.
 */
export function tally(name: string, kind: Known, answers: readonly Float64Array[], placed: readonly Float64Array[]): Tally {
  if (!answers.length || answers.length !== placed.length) throw new Error(`${name}: ${answers.length} answers and ${placed.length} sets of atoms`);
  const count = kind.molecule.atoms.length;
  const heavy = kind.molecule.atoms.flatMap(({ element }, i) => (element === "H" ? [] : [i]));
  const row: Tally = { name, atoms: count, beads: kind.beads.length, shapes: answers.length, off: { mean: 0, most: 0 }, bond: 0, hands: { count: 0, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: 0 };
  answers.forEach((answer, k) => {
    const positions = placed[k];
    if (positions.length !== 3 * count) throw new Error(`${name}, shape ${k + 1}: ${positions.length / 3} atoms came back for a molecule of ${count}`);
    const squares = heavy.reduce((sum, a) => sum + [0, 1, 2].reduce((s, axis) => s + (positions[3 * a + axis] - MIDDLE - answer[3 * a + axis]) ** 2, 0), 0);
    const off = Math.sqrt(squares / heavy.length);
    row.off = { mean: row.off.mean + off / row.shapes, most: Math.max(row.off.most, off) };
    const report = check([{ kind, beads: beadsAt(kind, answer, MIDDLE) }], { positions, first: Uint32Array.of(0, count) }, BOX);
    row.bond = Math.max(row.bond, report.bonds.most);
    row.threaded += report.threaded.bonds;
    for (const part of ["hands", "doubles"] as const) {
      row[part].count += report[part].count;
      row[part].wrong += report[part].wrong;
    }
  });
  return row;
}
