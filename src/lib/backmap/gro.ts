/** Reads and writes GROMACS's .gro structure files. Lengths are nm. */
import { lattice, type Box } from "./box";
import type { Atom } from "./shape";

export interface Structure {
  title: string;
  atoms: Omit<Atom, "element">[];
  /** nm, three numbers per atom */
  positions: Float64Array;
  /** nm: three sides for a rectangular box, or nine GROMACS numbers for a triclinic box */
  box: Box;
}

export function readGro(text: string): Structure {
  const lines = text.split(/\r?\n/);
  const count = Number(lines[1]);
  if (!Number.isInteger(count) || count < 1) throw new Error(`The second line of a .gro file is the number of atoms, not "${(lines[1] ?? "").slice(0, 40)}".`);
  if (lines.length < count + 3) throw new Error(`The .gro file says ${count} atoms, but it ends after ${lines.length} lines.`);
  // The number of decimals decides how wide the columns are
  const first = lines[2].slice(20);
  const width = first.indexOf(".", first.indexOf(".") + 1) - first.indexOf(".");
  const positions = new Float64Array(3 * count);
  const atoms = Array.from({ length: count }, (_, i) => {
    const line = lines[2 + i];
    for (let axis = 0; axis < 3; axis++) {
      const value = Number(line.slice(20 + axis * width, 20 + (axis + 1) * width) || NaN);
      if (!Number.isFinite(value)) throw new Error(`Line ${3 + i} of the .gro file has no position: "${line}"`);
      positions[3 * i + axis] = value;
    }
    return { residueNumber: Number(line.slice(0, 5)), residue: line.slice(5, 10).trim(), name: line.slice(10, 15).trim() };
  });
  const box = lines[2 + count].trim().split(/\s+/).map(Number);
  if (![3, 9].includes(box.length) || !box.every(Number.isFinite)) throw new Error(`The last line of the .gro file is no box: "${lines[2 + count]}"`);
  const parsed: Box = box.length === 9 && box.slice(3).some((v) => Math.abs(v) > 1e-12)
    ? (box as Box)
    : [box[0], box[1], box[2]];
  lattice(parsed);
  return { title: lines[0].trim(), atoms, positions, box: parsed };
}

export function writeGro({ title, atoms, positions, box }: Structure): string {
  // A position that is no number would be written as "NaN" and read by nobody: nothing of the kind leaves
  for (let i = 0; i < positions.length; i++)
    if (!Number.isFinite(positions[i])) throw new Error(`Atom ${Math.floor(i / 3) + 1} (${atoms[Math.floor(i / 3)]?.name ?? "without a name"}) has no position: ${positions[i]}. Nothing was written.`);
  if (positions.length !== 3 * atoms.length) throw new Error(`${atoms.length} atoms need ${3 * atoms.length} numbers for their positions, not ${positions.length}.`);
  const right = (text: string | number, width: number) => String(text).slice(0, width).padStart(width);
  const lines = atoms.map(({ name, residue, residueNumber }, i) => `${right(residueNumber % 100000, 5)}${residue.slice(0, 5).padEnd(5)}${right(name, 5)}${right((i + 1) % 100000, 5)}${[0, 1, 2].map((axis) => positions[3 * i + axis].toFixed(3).padStart(8)).join("")}`);
  return `${title.replace(/\s*\n\s*/g, " ")}\n${String(atoms.length).padStart(5)}\n${lines.join("\n")}\n${box.map((side) => side.toFixed(5).padStart(10)).join("")}\n`;
}
