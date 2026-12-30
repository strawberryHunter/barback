/** Finds the molecules in a bead structure and writes the system with all its atoms. Lengths are nm. */
import { lattice, minImage } from "./box";
import type { Structure } from "./gro";
import type { BeadMap } from "./map";
import { joined, type Bead, type Copy, type Kind, type Placed } from "./place";
import { shapeOf, type Molecule } from "./shape";

/** One kind of molecule as it is called in the bead structure. */
export interface Entry extends Kind {
  /** residue name of every bead; an empty one fits every residue */
  residues: string[];
  /** goes to the end of the system, as water and ions do */
  isSolvent?: boolean;
  /** what [ molecules ] of the topology calls it, and how many of those one entry holds: four waters in a W bead */
  topology: { name: string; count: number };
}

export function entryOf(molecule: Molecule, beads: Bead[], residues: string[] = beads.map(() => "")): Entry {
  return { molecule, beads, residues, shape: shapeOf(molecule), topology: { name: molecule.name, count: 1 } };
}

/**
 * The beads of a molecule from its maps. Maps that are called like its residues, as those of Backward are, hold for
 * every residue of that name and know its atoms by their names. Any other map is for the whole molecule and knows the
 * atoms by their numbers. `used` are the maps it took.
 */
export function beadsOf(molecule: Molecule, maps: readonly BeadMap[]): { beads: Bead[]; residues: string[]; named: number; used: BeadMap[] } {
  const residues = residuesOf(molecule);
  /** atoms that the map and the molecule call the same */
  let named = 0;
  const byName = residues.map(({ name, atoms }) => maps.find((map) => map.molecule === name && fits(map, molecule, atoms)));
  const beads: Bead[] = [];
  const names: string[] = [];
  let used: BeadMap[];
  const take = (map: BeadMap, place: (atom: BeadMap["atoms"][number]) => number | undefined, residue: string) => {
    for (const { name, atoms, shares } of map.beads) {
      const own = atoms.map((a, k) => ({ atom: place(map.atoms[a]), share: shares[k] })).filter((one): one is { atom: number; share: number } => one.atom !== undefined);
      named += atoms.filter((a) => molecule.atoms[place(map.atoms[a]) ?? -1]?.name === map.atoms[a].name).length;
      const total = own.reduce((sum, { share }) => sum + share, 0);
      if (total === 0 && atoms.length > 0) throw new Error(`${molecule.name}: there is no atom for the bead ${name}${residue ? ` of ${residue}` : ""}.`);
      beads.push({ name, atoms: own.map(({ atom }) => atom), shares: own.map(({ share }) => share / total) });
      names.push(residue);
    }
  };
  if (byName.every((map) => map !== undefined)) {
    used = [...new Set(byName as BeadMap[])];
    residues.forEach(({ name, atoms }, r) => {
      const known = new Map(atoms.map((a) => [molecule.atoms[a].name, a]));
      take(byName[r]!, (atom) => known.get(atom.name), name);
    });
  } else {
    const count = molecule.atoms.length;
    // A map of another molecule may have numbers that fit as well, but it calls a carbon an oxygen somewhere
    const sameElements = ({ atoms }: BeadMap) => atoms.filter(({ number, name }) => name.replace(/^\d+/, "")[0]?.toUpperCase() === molecule.atoms[number - 1].element[0]).length / atoms.length;
    const whole = maps
      .filter(({ atoms }) => atoms.length > count / 2 && atoms.every(({ number }) => number >= 1 && number <= count) && new Set(atoms.map(({ number }) => number)).size === atoms.length)
      .map((map) => ({ map, same: sameElements(map) }))
      .filter(({ same }) => same >= 0.9)
      .sort((a, b) => b.same - a.same || b.map.atoms.length - a.map.atoms.length)[0]?.map;
    if (!whole) throw new Error(noMap(molecule, residues, byName, maps));
    used = [whole];
    take(whole, ({ number }) => number - 1, whole.molecule ?? "");
  }
  takeAlong(molecule, beads);
  return { beads, residues: names, named, used };
}

interface Residue {
  name: string;
  atoms: number[];
}

function residuesOf(molecule: Molecule): Residue[] {
  const residues: Residue[] = [];
  molecule.atoms.forEach(({ residue, residueNumber }, i) => {
    const before = molecule.atoms[i - 1];
    if (!before || before.residue !== residue || before.residueNumber !== residueNumber) residues.push({ name: residue, atoms: [] });
    residues[residues.length - 1].atoms.push(i);
  });
  return residues;
}

/** Whether the residue has most of the atoms of a map. At the ends of a chain some are missing and there are others more. */
function fits(map: BeadMap, molecule: Molecule, atoms: readonly number[]): boolean {
  const names = new Set(atoms.map((a) => molecule.atoms[a].name));
  return map.atoms.filter(({ name }) => names.has(name)).length > map.atoms.length / 2;
}

function noMap(molecule: Molecule, residues: readonly Residue[], byName: readonly (BeadMap | undefined)[], maps: readonly BeadMap[]): string {
  const { name, atoms } = residues[byName.indexOf(undefined)];
  const called = maps.find((map) => map.molecule === name);
  if (called) {
    const some = (names: string[]) => `${names.slice(0, 5).join(" ")}${names.length > 5 ? " …" : ""}`;
    return `${molecule.name}: the map for ${name} calls its atoms ${some(called.atoms.map((atom) => atom.name))}, but in the structure they are ${some(atoms.map((a) => molecule.atoms[a].name))}. The names have to be the same.`;
  }
  return `${molecule.name}: there is no map for ${residues.length > 1 ? `its residue ${name}` : `its ${molecule.atoms.length} atoms`}. ${maps.length === 0 ? "No .map file was given." : `The maps given are for ${maps.map((map) => map.molecule ?? `a molecule of ${map.atoms.length} atoms`).join(", ")}.`}`;
}

/** Atoms of no bead, such as those a chain has more at its ends, go along with an atom they are bonded to. They do not count for the position of its bead. */
function takeAlong({ atoms, bonds }: Molecule, beads: Bead[]): void {
  const beadOf = new Map(beads.flatMap((bead) => bead.atoms.map((a) => [a, bead] as [number, Bead])));
  for (let left = atoms.length; left > 0 && beadOf.size < atoms.length; left--) {
    for (const [i, j] of bonds) for (const [here, there] of [[i, j], [j, i]]) {
      const bead = beadOf.get(there);
      if (!bead || beadOf.has(here)) continue;
      bead.atoms.push(here);
      bead.shares.push(0);
      beadOf.set(here, bead);
    }
  }
}

/** Beads in a row that nothing is known about yet. */
export interface Unknown {
  residue: string;
  /** names of the beads of one residue */
  beads: string[];
  /** how many residues like this there are */
  count: number;
}

export interface Found {
  /** `at` is the first bead of each in the structure */
  copies: (Copy & { kind: Entry; at: number })[];
  unknown: Unknown[];
}

/** nm; beads whose atoms are bonded are not further apart, so a longer way is the gap between two molecules */
const REACH = 1;

/**
 * Goes through a bead structure and takes the longest molecule that fits at every place: its beads have the right names,
 * and those that are joined lie next to each other.
 */
export function findMolecules(beads: Structure, entries: readonly Entry[]): Found {
  const longest = [...entries].sort((a, b) => b.beads.length - a.beads.length);
  const copies: Found["copies"] = [];
  const unknown = new Map<string, Unknown>();
  const { atoms, positions, box } = beads;
  for (let i = 0; i < atoms.length; ) {
    let taken: Found["copies"][number] | null = null;
    for (const kind of longest) {
      if (i + kind.beads.length > atoms.length || !kind.beads.every((bead, k) => atoms[i + k].name === bead.name && (kind.residues[k] === "" || atoms[i + k].residue === kind.residues[k]))) continue;
      const own = whole(positions.slice(3 * i, 3 * (i + kind.beads.length)), kind, box);
      if (!joined(kind).every((next, b) => next.every((c) => Math.hypot(own[3 * b] - own[3 * c], own[3 * b + 1] - own[3 * c + 1], own[3 * b + 2] - own[3 * c + 2]) <= REACH))) continue;
      taken = { kind, beads: own, at: i };
      break;
    }
    if (taken) {
      copies.push(taken);
      i += taken.kind.beads.length;
      continue;
    }
    let end = i + 1;
    while (end < atoms.length && atoms[end].residue === atoms[i].residue && atoms[end].residueNumber === atoms[i].residueNumber) end++;
    const names = atoms.slice(i, end).map(({ name }) => name);
    const key = `${atoms[i].residue} ${names.join(" ")}`;
    if (!unknown.has(key)) unknown.set(key, { residue: atoms[i].residue, beads: names, count: 0 });
    unknown.get(key)!.count++;
    i = end;
  }
  return { copies, unknown: [...unknown.values()] };
}

const partners = new WeakMap<Kind, [number, number][]>();

/** Puts a molecule together that the edge of the box has cut: every bead goes next to one it is joined to. */
function whole(x: Float64Array, kind: Kind, box: readonly number[]): Float64Array {
  let order = partners.get(kind);
  if (!order) {
    const beadsAt: number[][] = kind.molecule.atoms.map(() => []);
    kind.beads.forEach(({ atoms }, b) => atoms.forEach((a) => beadsAt[a].push(b)));
    const next = kind.beads.map(() => new Set<number>());
    const join = (a: number, b: number) => a !== b && (next[a].add(b), next[b].add(a));
    beadsAt.forEach((shared) => shared.forEach((b) => join(shared[0], b)));
    for (const [i, j] of kind.molecule.bonds) for (const a of beadsAt[i]) for (const b of beadsAt[j]) join(a, b);
    order = [];
    const seen = new Set<number>();
    for (let start = 0; start < kind.beads.length; start++) {
      if (seen.has(start)) continue;
      // A bead that nothing leads to, a virtual site for example, goes next to the one before it
      if (start > 0) order.push([start, start - 1]);
      seen.add(start);
      const queue = [start];
      for (let k = 0; k < queue.length; k++) for (const b of next[queue[k]]) if (!seen.has(b)) {
        seen.add(b);
        order.push([b, queue[k]]);
        queue.push(b);
      }
    }
    partners.set(kind, order);
  }
  const lat = lattice(box);
  for (const [b, to] of order) {
    const [dx, dy, dz] = minImage(x[3 * b] - x[3 * to], x[3 * b + 1] - x[3 * to + 1], x[3 * b + 2] - x[3 * to + 2], lat);
    x[3 * b] = x[3 * to] + dx;
    x[3 * b + 1] = x[3 * to + 1] + dy;
    x[3 * b + 2] = x[3 * to + 2] + dz;
  }
  return x;
}

/** The system with all atoms: the molecules in their order, then water and ions. `lines` is what [ molecules ] has to say. */
export function assemble(
  copies: readonly (Copy & { kind: Entry })[],
  { positions, first }: Placed,
  box: Structure["box"],
  title: string,
): { structure: Structure; lines: [string, number][]; where: { atom: number; residues: [number, number] }[] } {
  const order = copies.map((_, m) => m);
  const last = order.filter((m) => copies[m].kind.isSolvent).sort((a, b) => copies[a].kind.topology.name.localeCompare(copies[b].kind.topology.name) || a - b);
  const all = [...order.filter((m) => !copies[m].kind.isSolvent), ...last];
  const atoms: Structure["atoms"] = [];
  const x = new Float64Array(positions.length);
  const lines: [string, number][] = [];
  // Where each molecule is in the file: its first atom, counted from 1, and its residues as a .gro file counts them
  const where: { atom: number; residues: [number, number] }[] = copies.map(() => ({ atom: 0, residues: [0, 0] }));
  let residue = 0;
  for (const m of all) {
    const { molecule, topology } = copies[m].kind;
    let before = NaN;
    x.set(positions.subarray(3 * first[m], 3 * first[m + 1]), 3 * atoms.length);
    where[m].atom = atoms.length + 1;
    where[m].residues[0] = (residue + 1) % 100000;
    for (const atom of molecule.atoms) {
      if (atom.residueNumber !== before) residue++;
      before = atom.residueNumber;
      atoms.push({ name: atom.name, residue: atom.residue, residueNumber: residue });
    }
    where[m].residues[1] = residue % 100000;
    if (lines.length > 0 && lines[lines.length - 1][0] === topology.name) lines[lines.length - 1][1] += topology.count;
    else lines.push([topology.name, topology.count]);
  }
  return { structure: { title, atoms, positions: x, box }, lines, where };
}
