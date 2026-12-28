/**
 * What a piece of pasted text is: a structure file of a format Barback reads, or one line to look up as a name or a
 * SMILES string.
 */

export type Pasted = { kind: "file"; filename: string } | { kind: "query"; query: string } | null;

/** The file name a pasted structure would have had, by what the text looks like; null when it is no structure. */
export function pastedFilename(text: string): string | null {
  const lines = text.replace(/\r/g, "").split("\n");
  if (/^\s*\[\s*(moleculetype|atoms)\s*\]/m.test(text)) return "pasted.itp";
  if (text.includes("@<TRIPOS>MOLECULE")) return "pasted.mol2";
  if (/^M {2}END/m.test(text) || / V[23]000\s*$/m.test(text)) return "pasted.sdf";
  if (lines.some((l) => /^(ATOM {2}|HETATM)/.test(l))) return "pasted.pdb";
  const count = Number(lines[1]?.trim());
  // .gro: a title, the number of atoms, then lines with three places in nm at fixed columns
  if (Number.isInteger(count) && count > 0 && lines.length >= count + 3 && /^.{20}\s*-?\d+\.\d{3}\s*-?\d+\.\d{3}\s*-?\d+\.\d{3}/.test(lines[2])) return "pasted.gro";
  const first = Number(lines[0]?.trim());
  // .xyz: the number of atoms, a comment, then element and three numbers
  if (Number.isInteger(first) && first > 0 && lines.length >= first + 2 && /^\s*[A-Za-z]{1,2}\s+-?\d*\.?\d+\s+-?\d*\.?\d+\s+-?\d*\.?\d+/.test(lines[2] ?? "")) return "pasted.xyz";
  return null;
}

/** Reads pasted text as a structure file or as one short line to look up; null for anything else. */
export function pasted(text: string): Pasted {
  const filename = pastedFilename(text);
  if (filename) return { kind: "file", filename };
  const line = text.trim();
  if (line && !line.includes("\n") && line.length <= 200) return { kind: "query", query: line };
  return null;
}
