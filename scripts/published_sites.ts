/** Reads a published GROMACS topology far enough to say which of a molecule's beads are virtual sites. */

/**
 * The bead numbers that the moleculetype called `id` writes as virtual sites, and how many beads it has.
 * A file may hold several moleculetypes; the first one with that name is the one read. Null when there is none.
 */
export function publishedSites(text: string, id: string): { sites: number[]; beads: number } | null {
  let section = "";
  let molecule: string | null = null;
  let rows: Record<string, string[][]> = {};
  let wanted: Record<string, string[][]> | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split(";")[0].trim();
    if (!line || line.startsWith("#")) continue;
    const head = /^\[\s*(\w+)\s*\]$/.exec(line);
    if (head) {
      section = head[1];
      continue;
    }
    if (section === "moleculetype") {
      if (molecule === id && !wanted) wanted = rows;
      molecule = line.split(/\s+/)[0];
      rows = {};
      continue;
    }
    (rows[section] ??= []).push(line.split(/\s+/));
  }
  if (molecule === id && !wanted) wanted = rows;
  if (!wanted) return null;
  const sites = new Set<number>();
  for (const [key, lines] of Object.entries(wanted)) if (key.startsWith("virtual_sites")) for (const row of lines) sites.add(Number(row[0]));
  return { sites: [...sites].sort((a, b) => a - b), beads: (wanted.atoms ?? []).length };
}
