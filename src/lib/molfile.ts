/**
 * Writes the molecule as an MDL V2000 molfile: the heavy atoms with their bond orders and formal charges,
 * hydrogens left implicit. It is what the PubChem lookup sends, and nothing else uses it.
 *
 * Coordinates are angstroms, as a molfile wants them; a molecule read without positions is written flat at
 * the origin, which is enough for a search by structure.
 */
import type { Chem } from "./perceive";

/** The charge code a V2000 atom line uses: 0 none, 3 is +1, 2 is +2, 1 is +3, 5 is -1, 6 is -2, 7 is -3. */
function chargeCode(q: number): number {
  if (q === 0) return 0;
  if (q > 0) return q <= 3 ? 4 - q : 0;
  return q >= -3 ? 4 - q : 0;
}

const pad = (text: string, width: number) => text.padStart(width);
const coord = (v: number) => pad(v.toFixed(4), 10);

/**
 * `chem` as a molfile. `xyz` are the angstrom positions of the heavy atoms in the order of `chem.atoms`;
 * an empty list writes every atom at the origin. The title line carries `name`.
 */
export function writeMolfile(chem: Chem, xyz: readonly (readonly number[])[], name = ""): string {
  if (xyz.length && xyz.length !== chem.atoms.length) throw new Error(`the molecule has ${chem.atoms.length} heavy atoms but ${xyz.length} positions`);
  if (chem.atoms.length > 999 || chem.bonds.length > 999) throw new Error(`a V2000 molfile holds at most 999 atoms and bonds; this one has ${chem.atoms.length} and ${chem.bonds.length}`);
  const lines = [name.slice(0, 80), "  Barback", "", `${pad(`${chem.atoms.length}`, 3)}${pad(`${chem.bonds.length}`, 3)}  0  0  0  0  0  0  0  0999 V2000`];
  chem.atoms.forEach((atom, i) => {
    const p = xyz.length ? xyz[i] : [0, 0, 0];
    lines.push(`${coord(p[0])}${coord(p[1])}${coord(p[2])} ${atom.el.padEnd(3)} 0${pad(`${chargeCode(chem.q[i])}`, 3)}  0  0  0  0  0  0  0  0  0  0`);
  });
  chem.bonds.forEach(([a, b], k) => {
    // an aromatic ring is written in its Kekule form, which every reader takes; bond type 4 is for queries only
    lines.push(`${pad(`${a + 1}`, 3)}${pad(`${b + 1}`, 3)}${pad(`${chem.order[k] || 1}`, 3)}  0`);
  });
  // the charge block repeats the charges, since many readers trust it over the atom line
  const charged = chem.q.map((q, i) => [i + 1, q] as const).filter(([, q]) => q !== 0);
  for (let i = 0; i < charged.length; i += 8) {
    const part = charged.slice(i, i + 8);
    lines.push(`M  CHG${pad(`${part.length}`, 3)}${part.map(([at, q]) => `${pad(`${at}`, 4)}${pad(`${q}`, 4)}`).join("")}`);
  }
  lines.push("M  END", "");
  return lines.join("\n");
}
