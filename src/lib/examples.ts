/** The published beads behind a type: which chemical groups have it, and how often. */
import { keyOf, type LibraryMolecule } from "./library";
import { splitType, type TypedBead } from "./typing";

/** A chemical group that published beads of one type are made of. */
export interface Example {
  type: string;
  /** the smallest published molecule that shows it, and the atoms of the bead there */
  key: string;
  id: string;
  name: string;
  atoms: number[];
  /** in how many published molecules this group has this type */
  molecules: number;
}

/** Published beads grouped by type and by what they are made of, the most common first. `of` picks a type (SN4a) or a level (N4). */
export function examplesOf(of: string, typed: readonly TypedBead[], molecules: readonly LibraryMolecule[]): Example[] {
  const groups = new Map<string, { type: string; best: TypedBead; molecules: Set<number> }>();
  for (const bead of typed) {
    const { family, level: number } = splitType(bead.type);
    if (bead.type !== of && `${family}${number || ""}` !== of) continue;
    const key = `${bead.type} ${[...bead.profile.own[0]].map(([label, weight]) => `${label}:${weight}`).sort().join(" ")}`;
    const group = groups.get(key);
    if (!group) groups.set(key, { type: bead.type, best: bead, molecules: new Set([bead.molecule]) });
    else {
      group.molecules.add(bead.molecule);
      if (molecules[bead.molecule].chem.atoms.length < molecules[group.best.molecule].chem.atoms.length) group.best = bead;
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.molecules.size - a.molecules.size || molecules[a.best.molecule].chem.atoms.length - molecules[b.best.molecule].chem.atoms.length)
    .map(({ type, best, molecules: seen }) => {
      const m = molecules[best.molecule];
      return { type, key: keyOf(m), id: m.id, name: m.name, atoms: best.atoms, molecules: seen.size };
    });
}

/** How many published beads each type has. */
export function countTypes(typed: readonly TypedBead[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { type } of typed) out[type] = (out[type] ?? 0) + 1;
  return out;
}
