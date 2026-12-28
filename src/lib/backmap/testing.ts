/** The files a person would have of a molecule, for the tests. */
import type { Molecule } from "./shape";

const MASS: Record<string, number> = { H: 1.008, C: 12.011, N: 14.007, O: 15.999 };

/** The files a person would have of a molecule; lengths in a PDB file are Angstrom. */
export const pdbOf = ({ atoms, positions }: Molecule): string =>
  atoms.map(({ name, element, residue, residueNumber }, i) => `ATOM  ${String(i + 1).padStart(5)} ${name.padEnd(4)} ${residue.slice(0, 3).padEnd(3)} A${String(residueNumber).padStart(4)}    ${[0, 1, 2].map((axis) => (10 * positions[3 * i + axis]).toFixed(3).padStart(8)).join("")}  1.00  0.00          ${element.padStart(2)}`).join("\n") + "\nEND\n";
export const itpOf = ({ atoms, bonds }: Pick<Molecule, "atoms" | "bonds">, name: string): string =>
  [`[ moleculetype ]\n${name} 3\n\n[ atoms ]`, ...atoms.map(({ name: atom, element, residue, residueNumber }, i) => `${i + 1} ${element.toLowerCase()}x ${residueNumber} ${residue} ${atom} ${i + 1} 0.000 ${MASS[element]}`), "\n[ bonds ]", ...bonds.map(([i, j]) => `${i + 1} ${j + 1} 1`), ""].join("\n");
