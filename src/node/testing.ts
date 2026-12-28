/** Helpers for the tests of the command line and the MCP server. */
import { readGro, writeGro } from "../lib/backmap/gro";

/** A bead structure in .gro with one more bead, of a residue nobody gave a structure for. */
export function withStranger(gro: string): string {
  const lines = gro.trimEnd().split("\n");
  const count = Number(lines[1]);
  if (!Number.isInteger(count) || lines.length !== count + 3) throw new Error(`this is no .gro file: its second line says ${lines[1]} and it has ${lines.length} lines`);
  const stranger = `  999XXX     X1${String((count + 1) % 100000).padStart(5)}   0.100   0.100   0.100`;
  return `${[lines[0], String(count + 1).padStart(5), ...lines.slice(2, -1), stranger, lines[lines.length - 1]].join("\n")}\n`;
}

/** The first `beads` beads of a bead structure in .gro, folded into a cube with sides of `side` nm: too tight for all their atoms. */
export function squeezed(gro: string, beads: number, side: number): string {
  const all = readGro(gro);
  if (!Number.isInteger(beads) || beads < 1 || beads > all.atoms.length) throw new Error(`cannot keep ${beads} beads of a structure with ${all.atoms.length}`);
  if (!(side > 0)) throw new Error(`a box needs a side above 0 nm, not ${side}`);
  const positions = Float64Array.from(all.positions.subarray(0, 3 * beads), (v) => ((v % side) + side) % side);
  return writeGro({ title: `${beads} beads in a box of ${side} nm`, atoms: all.atoms.slice(0, beads), positions, box: [side, side, side] });
}
