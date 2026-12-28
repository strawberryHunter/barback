/** From the files of one molecule to its atoms: a structure gives the positions and hands, a topology the order and the names. */
import { readStructure, type RawStructure } from "../formats/structure";
import { components, isomorphism, neighbours as sortedNeighbours } from "../graph";
import type { Bead } from "./place";
import { stereocentres } from "./check";
import { volume, type Molecule, type Pair } from "./shape";

/** Covalent radii, Angstrom: B. Cordero et al., Dalton Trans. 2008, 2832. */
const COVALENT: Record<string, number> = { H: 0.31, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57, Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, Se: 1.2, Br: 1.2, I: 1.39 };

/** Atoms closer than the sum of their covalent radii and 0.4 Angstrom are bonded. Positions in Angstrom. */
export function bondsFromDistances(elements: readonly string[], xyz: readonly (readonly number[])[]): Pair[] {
  const radius = elements.map((element) => COVALENT[element] ?? 0);
  const bonds: Pair[] = [];
  const order = xyz.map((_, i) => i).sort((a, b) => xyz[a][0] - xyz[b][0]);
  for (let p = 0; p < order.length; p++) {
    const i = order[p];
    for (let q = p + 1; q < order.length && xyz[order[q]][0] - xyz[i][0] < 3.2; q++) {
      const j = order[q];
      if (radius[i] === 0 || radius[j] === 0 || (elements[i] === "H" && elements[j] === "H")) continue;
      if (Math.hypot(xyz[i][0] - xyz[j][0], xyz[i][1] - xyz[j][1], xyz[i][2] - xyz[j][2]) < radius[i] + radius[j] + 0.4) bonds.push(i < j ? [i, j] : [j, i]);
    }
  }
  return bonds.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** One molecule with all its atoms from a structure file. */
export function moleculeFrom(raw: RawStructure, name: string): Molecule {
  if (raw.format === "itp") throw new Error(`${name}: a topology has no positions. Its atoms need a structure as well (.pdb, .gro, .mol2 or .sdf).`);
  const elements = raw.atoms.map(({ el }) => el);
  if (!elements.includes("H") && elements.includes("C")) throw new Error(`${name}: the structure has no hydrogens. Please add them first, for example with gmx pdb2gmx or Open Babel.`);
  const listed = raw.bonds ?? [];
  // A PDB file often lists only some of its bonds
  const bonds = raw.format === "mol" || raw.format === "mol2" ? listed : [...new Map([...listed, ...bondsFromDistances(elements, raw.atoms.map(({ xyz }) => xyz))].map((bond) => [bond.join(" "), bond])).values()];
  const pieces = components(sortedNeighbours(elements.length, bonds));
  if (pieces.length !== 1) throw new Error(`${name}: the structure falls into ${pieces.length} pieces that are not bonded to each other. It has to be one whole molecule, not cut by the edge of the box.`);
  return {
    name,
    atoms: raw.atoms.map(({ el, name: atom, res, resId }) => ({ element: el, name: atom, residue: res || name, residueNumber: resId || 1 })),
    bonds,
    positions: Float64Array.from(raw.atoms.flatMap(({ xyz }) => xyz.map((v) => v / 10))),
  };
}

/** The atoms of a topology in its order and with its names. */
export interface Topology {
  name: string;
  atoms: Molecule["atoms"];
  bonds: Pair[];
}

export function topologyFrom(text: string): Topology {
  const raw = readStructure(text, "molecule.itp");
  return { name: raw.title, atoms: raw.atoms.map(({ el, name, res, resId }) => ({ element: el, name, residue: res, residueNumber: resId })), bonds: raw.bonds ?? [] };
}

/**
 * Gives a structure the order and the names of a topology. Atoms with the same names are matched by them, all others by
 * element and bonds, so the two files may count them differently. A topology may have fewer hydrogens than the
 * structure, at the open ends of a polymer or in a united-atom force field; those hydrogens are left out.
 * `from[i]` is the atom of the structure that has become atom i.
 */
export function inOrderOf(topology: Topology, molecule: Molecule): { molecule: Molecule; from: number[]; leftOut: number } {
  const from = matchOf(topology, molecule);
  if (!from) throw new Error(`${topology.name}: its topology (${formula(topology.atoms)}, ${topology.bonds.length} bonds) and the structure ${molecule.name} (${formula(molecule.atoms)}, ${molecule.bonds.length} bonds) are not the same molecule.`);
  return {
    molecule: { name: topology.name, atoms: topology.atoms, bonds: topology.bonds, positions: Float64Array.from(from.flatMap((k) => [...molecule.positions.subarray(3 * k, 3 * k + 3)])) },
    from,
    leftOut: molecule.atoms.length - topology.atoms.length,
  };
}

/** For every atom of a topology its atom in a structure, or null when the two are not the same molecule. */
export function matchOf(topology: Topology, molecule: Molecule): number[] | null {
  return byName(topology, molecule) ?? byBonds(topology, molecule);
}

type Graph = Pick<Molecule, "atoms" | "bonds">;
const elementsOf = ({ atoms }: Graph) => atoms.map(({ element }) => element);
const nextOf = ({ atoms, bonds }: Graph) => sortedNeighbours(atoms.length, bonds);

function byName(topology: Graph, molecule: Graph): number[] | null {
  if (topology.atoms.length !== molecule.atoms.length || topology.bonds.length !== molecule.bonds.length) return null;
  const first = ({ atoms }: Graph) => atoms[0].residueNumber;
  const names = (graph: Graph) => graph.atoms.map(({ name, residueNumber }) => `${residueNumber - first(graph)} ${name}`);
  const at = new Map(names(molecule).map((name, i) => [name, i]));
  const from = names(topology).map((name) => at.get(name) ?? -1);
  if (at.size !== from.length || new Set(from).size !== from.length || from.includes(-1)) return null;
  if (!topology.atoms.every(({ element }, i) => element === molecule.atoms[from[i]].element)) return null;
  const bonds = new Set(molecule.bonds.flatMap(([i, j]) => [`${i} ${j}`, `${j} ${i}`]));
  return topology.bonds.every(([i, j]) => bonds.has(`${from[i]} ${from[j]}`)) ? from : null;
}

function byBonds(topology: Graph, molecule: Graph): number[] | null {
  const same = isomorphism(elementsOf(topology), nextOf(topology), elementsOf(molecule), nextOf(molecule));
  if (same || topology.atoms.length >= molecule.atoms.length) return same;
  const [a, b] = [withoutHydrogens(topology), withoutHydrogens(molecule)];
  const heavy = isomorphism(a.labels, a.next, b.labels, b.next, (i, j) => a.hydrogens[i].length <= b.hydrogens[j].length);
  if (!heavy) return null;
  const from = new Array<number>(topology.atoms.length).fill(-1);
  heavy.forEach((j, i) => {
    from[a.atoms[i]] = b.atoms[j];
    a.hydrogens[i].forEach((h, k) => (from[h] = b.hydrogens[j][k]));
  });
  return from.includes(-1) ? null : from;
}

/** The atoms that are no hydrogens, with their bonds among themselves and the hydrogens on each. */
function withoutHydrogens(graph: Graph): { atoms: number[]; labels: string[]; next: number[][]; hydrogens: number[][] } {
  const next = nextOf(graph);
  const isHydrogen = (i: number) => graph.atoms[i].element === "H";
  const atoms = next.flatMap((_, i) => (isHydrogen(i) ? [] : [i]));
  const place = new Map(atoms.map((i, k) => [i, k]));
  return {
    atoms,
    labels: atoms.map((i) => graph.atoms[i].element),
    next: atoms.map((i) => next[i].filter((k) => !isHydrogen(k)).map((k) => place.get(k)!)),
    hydrogens: atoms.map((i) => next[i].filter(isHydrogen)),
  };
}

/** Like C16H24Cl8: carbon and hydrogen first, then the alphabet. */
export function formula(atoms: readonly { element: string }[]): string {
  const count = new Map<string, number>();
  for (const { element } of atoms) count.set(element, (count.get(element) ?? 0) + 1);
  const rank = (element: string) => (element === "C" ? "0" : element === "H" ? "1" : element);
  return [...count].sort(([a], [b]) => (rank(a) < rank(b) ? -1 : 1)).map(([element, n]) => element + (n > 1 ? n : "")).join("");
}

/**
 * Beads of a whole molecule whose atoms are now counted differently: `from[i]` is the number atom i had before. An atom
 * that is no longer there leaves its bead.
 */
export function renumber(beads: readonly Bead[], from: readonly number[]): Bead[] {
  const now = new Map(from.map((before, i) => [before, i]));
  return beads.map(({ name, atoms, shares }) => {
    const kept = atoms.flatMap((a, k) => (now.has(a) ? [{ atom: now.get(a)!, share: shares[k] }] : []));
    const total = kept.reduce((sum, { share }) => sum + share, 0);
    if (total === 0 && atoms.length > 0) throw new Error(`No atom is left that counts for the position of the bead ${name}.`);
    return { name, atoms: kept.map(({ atom }) => atom), shares: kept.map(({ share }) => share / total) };
  });
}

/**
 * For every stereocentre its atom and hand: 1 when its first three neighbours, in the order of the atoms, turn one way
 * and -1 when they turn the other. Two structures of one molecule with the same order of atoms have the same list
 * exactly when no centre differs.
 */
export function handsOf(molecule: Molecule): { atom: number; hand: number }[] {
  const next = sortedNeighbours(molecule.atoms.length, molecule.bonds);
  return stereocentres(molecule).map((atom) => ({ atom, hand: Math.sign(volume(molecule.positions, atom, next[atom][0], next[atom][1], next[atom][2])) }));
}
