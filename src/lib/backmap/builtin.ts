/** Molecules that need no files: water, and ions of one atom. Lengths are nm. */
import type { Molecule } from "./shape";
import { entryOf, type Entry } from "./system";

/** How water and ions are called in the files of a force field. */
export type Naming = "gromacs" | "charmm" | "charmm-gui";

interface Names {
  label: string;
  water: { residue: string; atoms: [string, string, string] };
  /** by element */
  ions: Record<string, string>;
}

const GROMACS_WATER: Names["water"] = { residue: "SOL", atoms: ["OW", "HW1", "HW2"] };
const CHARMM_IONS = { Na: "SOD", Cl: "CLA", K: "POT", Ca: "CAL", Mg: "MG" };

export const NAMINGS: Record<Naming, Names> = {
  gromacs: { label: "SOL, NA, CL (force fields that come with GROMACS)", water: GROMACS_WATER, ions: { Na: "NA", Cl: "CL", K: "K", Ca: "CA", Mg: "MG" } },
  charmm: { label: "SOL, SOD, CLA (CHARMM36 for GROMACS)", water: GROMACS_WATER, ions: CHARMM_IONS },
  "charmm-gui": { label: "TIP3, SOD, CLA (CHARMM-GUI)", water: { residue: "TIP3", atoms: ["OH2", "H1", "H2"] }, ions: CHARMM_IONS },
};

/** nm and degrees, as in TIP3P: W. L. Jorgensen et al., J. Chem. Phys. 1983, 79, 926 */
const OH = 0.09572;
const HOH = 104.52;
/** nm between the oxygens of the waters of one bead, before they are placed */
const OO = 0.28;

/** Water beads of Martini and how many molecules each stands for. */
export const WATER_BEADS: [bead: string, molecules: number][] = [["W", 4], ["SW", 3], ["TW", 2]];

/** Ion beads of Martini 3 and Martini 2, and their element. */
export const ION_BEADS: [bead: string, element: string][] = [["NA", "Na"], ["NA+", "Na"], ["CL", "Cl"], ["CL-", "Cl"], ["K", "K"], ["K+", "K"], ["CA", "Ca"], ["CA+", "Ca"], ["MG", "Mg"], ["MG+", "Mg"]];

const CORNERS: Record<number, number[][]> = {
  1: [[0, 0, 0]],
  2: [[1, 0, 0], [-1, 0, 0]],
  3: [0, 1, 2].map((k) => [Math.cos((2 * Math.PI * k) / 3), Math.sin((2 * Math.PI * k) / 3), 0]),
  4: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((corner) => corner.map((v) => v / Math.sqrt(3))),
};
/** nm from the middle to each oxygen, so that neighbours are OO apart */
const OUT: Record<number, number> = { 1: 0, 2: OO / 2, 3: OO / Math.sqrt(3), 4: OO * Math.sqrt(3 / 8) };

/** Some water molecules around a point, the hydrogens outside. */
export function waters(count: number, { residue, atoms }: Names["water"]): Molecule {
  const corners = CORNERS[count];
  if (!corners) throw new Error(`A bead of ${count} water molecules is not known; 1 to 4 are.`);
  const half = (HOH * Math.PI) / 360;
  const positions: number[] = [];
  corners.forEach((corner) => {
    const out = count === 1 ? [1, 0, 0] : corner;
    // Any direction across
    const along = Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const across = [out[1] * along[2] - out[2] * along[1], out[2] * along[0] - out[0] * along[2], out[0] * along[1] - out[1] * along[0]];
    const size = Math.hypot(...across);
    const oxygen = corner.map((v) => v * OUT[count]);
    positions.push(...oxygen);
    for (const side of [1, -1]) positions.push(...oxygen.map((v, axis) => v + OH * (Math.cos(half) * out[axis] + (side * Math.sin(half) * across[axis]) / size)));
  });
  return {
    name: residue,
    atoms: corners.flatMap((_, k) => atoms.map((name, n) => ({ name, element: n === 0 ? "O" : "H", residue, residueNumber: k + 1 }))),
    bonds: corners.flatMap((_, k) => [[3 * k, 3 * k + 1], [3 * k, 3 * k + 2]] as [number, number][]),
    positions: Float64Array.from(positions),
  };
}

/** Water and ions as the molecules of a bead structure. */
export function builtIn(naming: Naming): Entry[] {
  const { water, ions } = NAMINGS[naming];
  const entries: Entry[] = [];
  for (const [bead, count] of WATER_BEADS) {
    const molecule = waters(count, water);
    // The bead is at the middle of the oxygens; the hydrogens come along
    const shares = molecule.atoms.map(({ element }) => (element === "O" ? 1 / count : 0));
    entries.push({ ...entryOf(molecule, [{ name: bead, atoms: molecule.atoms.map((_, i) => i), shares }], [bead]), isSolvent: true, topology: { name: water.residue, count } });
  }
  for (const [bead, element] of ION_BEADS) {
    const name = ions[element];
    const molecule: Molecule = { name, atoms: [{ name, element, residue: name, residueNumber: 1 }], bonds: [], positions: new Float64Array(3) };
    // The residue of an ion bead is ION, or the name of the ion itself
    for (const residue of new Set(["ION", bead, bead.replace(/[+-]$/, "")])) {
      entries.push({ ...entryOf(molecule, [{ name: bead, atoms: [0], shares: [1] }], [residue]), isSolvent: true, topology: { name, count: 1 } });
    }
  }
  return entries;
}
