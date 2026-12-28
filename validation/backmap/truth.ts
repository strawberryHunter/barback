/**
 * Molecules whose atoms are known are turned into beads and back: npx vite-node scripts/check_backmap.ts
 * The atoms start from another shape of the molecule than the one that has to come out.
 */
import { check } from "../../src/lib/backmap/check";
import { place } from "../../src/lib/backmap/place";
import { beadsAt, load } from "./molecules";

const BOX: [number, number, number] = [20, 20, 20];
const MIDDLE = 10;

export interface Row {
  name: string;
  atoms: number;
  beads: number;
  shapes: number;
  /** nm, heavy atoms, root mean square distance to the answer: mean over the shapes, and the worst */
  off: { mean: number; most: number };
  /** nm, largest deviation of a bond length */
  bond: number;
  hands: { count: number; wrong: number };
  doubles: { count: number; wrong: number };
  threaded: number;
  /** ms per molecule */
  time: number;
}

export function compare(name: string): Row {
  const kind = load(name);
  const heavy = kind.molecule.atoms.flatMap(({ element }, i) => (element === "H" ? [] : [i]));
  const row: Row = { name, atoms: kind.molecule.atoms.length, beads: kind.beads.length, shapes: kind.answers.length, off: { mean: 0, most: 0 }, bond: 0, hands: { count: 0, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: 0, time: 0 };
  kind.answers.forEach((answer, k) => {
    const copy = { kind, beads: beadsAt(kind, answer, MIDDLE) };
    const start = performance.now();
    const placed = place([copy], BOX, { seed: k + 1 });
    row.time += (performance.now() - start) / row.shapes;
    const squares = heavy.reduce((sum, a) => sum + [0, 1, 2].reduce((s, axis) => s + (placed.positions[3 * a + axis] - MIDDLE - answer[3 * a + axis]) ** 2, 0), 0);
    const off = Math.sqrt(squares / heavy.length);
    row.off = { mean: row.off.mean + off / row.shapes, most: Math.max(row.off.most, off) };
    const report = check([copy], placed, BOX);
    row.bond = Math.max(row.bond, report.bonds.most);
    row.threaded += report.threaded.bonds;
    for (const part of ["hands", "doubles"] as const) {
      row[part].count += report[part].count;
      row[part].wrong += report[part].wrong;
    }
  });
  return row;
}
