/** Helpers for the tests of the command line and the MCP server. */

/** A bead structure in .gro with one more bead, of a residue nobody gave a structure for. */
export function withStranger(gro: string): string {
  const lines = gro.trimEnd().split("\n");
  const count = Number(lines[1]);
  if (!Number.isInteger(count) || lines.length !== count + 3) throw new Error(`this is no .gro file: its second line says ${lines[1]} and it has ${lines.length} lines`);
  const stranger = `  999XXX     X1${String((count + 1) % 100000).padStart(5)}   0.100   0.100   0.100`;
  return `${[lines[0], String(count + 1).padStart(5), ...lines.slice(2, -1), stranger, lines[lines.length - 1]].join("\n")}\n`;
}
