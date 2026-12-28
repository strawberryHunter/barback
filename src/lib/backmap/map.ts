/** Reads which atoms belong to which bead: the .map files of Backward, cgbuilder and Barback. */
import type { Bead } from "./place";

export interface BeadMap {
  /** residue or molecule the map is for, where the file says so */
  molecule?: string;
  beads: Bead[];
  /** the atoms in the order of the file; `number` is their place in the molecule, counted from 1 */
  atoms: { number: number; name: string }[];
}

/**
 * An atom that is listed with several beads is shared: with "NC3 NC3 NC3 PO4" three quarters of it count for NC3 and one
 * for PO4. With "!NC3" it goes along with the bead but does not count for its position. The atoms of a bead are given by
 * their place in the list.
 */
export function readMap(text: string): BeadMap {
  let section = "";
  let molecule: string | undefined;
  const names: string[] = [];
  const rows: { number: number; name: string; beads: string[] }[] = [];
  text.split(/\r?\n/).forEach((raw, k) => {
    const line = raw.split(";")[0].trim();
    const head = line.match(/^\[\s*(\w+)\s*\]$/);
    if (head) section = head[1];
    else if (line === "") return;
    else if (section === "molecule") molecule ??= line.split(/\s+/)[0];
    else if (section === "martini") names.push(...line.split(/\s+/));
    else if (section === "atoms") {
      const [number, name, ...beads] = line.split(/\s+/);
      if (!/^\d+$/.test(number) || name === undefined) throw new Error(`Line ${k + 1} of the .map file is no atom: "${raw}"`);
      rows.push({ number: Number(number), name, beads });
    }
  });
  if (names.length === 0) throw new Error("The .map file has no [ martini ] section with the names of the beads.");
  const doubled = names.find((name, k) => names.indexOf(name) !== k);
  if (doubled) throw new Error(`The .map file has two beads called ${doubled}.`);
  const beads: Bead[] = names.map((name) => ({ name, atoms: [], shares: [] }));
  rows.forEach(({ name, beads: listed }, atom) => {
    for (const one of new Set(listed)) {
      const bead = beads[names.indexOf(one.replace(/^!/, ""))];
      if (!bead) throw new Error(`Atom ${name} of the .map file belongs to ${one}, which is not in its [ martini ] section.`);
      bead.atoms.push(atom);
      bead.shares.push(one.startsWith("!") ? 0 : listed.filter((other) => other === one).length / listed.length);
    }
  });
  if (beads.every(({ atoms }) => atoms.length === 0)) throw new Error("No bead of the .map file has atoms.");
  // A bead without atoms is a virtual site: it follows from the others and places nothing
  for (const bead of beads) {
    const total = bead.shares.reduce((sum, share) => sum + share, 0);
    if (total === 0 && bead.atoms.length > 0) throw new Error(`No atom of the .map file counts for the position of ${bead.name}.`);
    bead.shares = bead.shares.map((share) => share / total);
  }
  return { molecule, beads, atoms: rows.map(({ number, name }) => ({ number, name })) };
}
