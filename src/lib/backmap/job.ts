/** From the files a person brings to the files they take home. Nothing here knows about the page. Lengths are nm. */
import type { Box } from "./box";
import { builtIn, type Naming } from "./builtin";
import { breakdown, inspect, type Breakdown, type Each, type Report } from "./check";
import { writeGro, type Structure } from "./gro";
import { bare, entriesFrom, sortOut, type Given, type Pool } from "./inputs";
import { relaxFiles, topologyText, type Family, type TopologyFile } from "./outputs";
import { joined, place, reseedMolecules, type Placed } from "./place";
import { assemble, findMolecules, type Entry, type Found, type Unknown } from "./system";

/** Which force field the files are for: it decides what water and ions are called, and the cut-offs of the first run. */
export type Target = "charmm" | "charmm-gui" | "amber";

export const TARGETS: Record<Target, { label: string; says: string; naming: Naming; family: Family }> = {
  charmm: { label: "CHARMM36 for GROMACS", says: "Water is called SOL, ions SOD and CLA. Forces are switched off between 1.0 and 1.2 nm.", naming: "charmm", family: "charmm" },
  "charmm-gui": { label: "CHARMM-GUI", says: "Water is called TIP3, ions SOD and CLA. Forces are switched off between 1.0 and 1.2 nm.", naming: "charmm-gui", family: "charmm" },
  amber: { label: "AMBER in GROMACS", says: "Water is called SOL, ions NA and CL. The cut-off is 1.0 nm.", naming: "gromacs", family: "amber" },
};

const NUMBER: Record<string, number> = { H: 1, C: 6, N: 7, O: 8, F: 9, Na: 11, Mg: 12, Si: 14, P: 15, S: 16, Cl: 17, K: 19, Ca: 20, Br: 35, I: 53 };
/** Any other element */
export const OTHER = 255;
export const numberOf = (element: string): number => NUMBER[element] ?? OTHER;

/** The element a bead is colored by: the rarest of its heavy atoms. */
const RANK = [15, 7, 16, 17, 9, 35, 53, 8];
export function tellingElement(elements: readonly number[]): number {
  for (const one of RANK) if (elements.includes(one)) return one;
  return elements.find((element) => element !== 6 && element !== 1) ?? 6;
}

/** What there is to draw. */
export interface Scene {
  box: Box;
  beads: {
    /** nm; a molecule that the edge of the box has cut is put together */
    positions: Float32Array;
    /** heavy atoms each stands for; 0 when nothing is known about it */
    heavy: Uint8Array;
    /** atomic number of the atom it is colored by; 0 when nothing is known */
    element: Uint8Array;
    /** which molecule each belongs to, counted through the structure; -1 when nothing is known */
    molecule: Int32Array;
    /** 1 for water */
    water: Uint8Array;
    /** two beads for every pair that is joined */
    bonds: Uint32Array;
    /** optional Martini 3 bead types for family colouring in single-molecule views */
    types?: readonly string[];
  };
  /** null until they are placed */
  atoms: {
    positions: Float32Array;
    /** atomic numbers */
    element: Uint8Array;
    /** the bead each comes out of */
    bead: Uint32Array;
    bonds: Uint32Array;
  } | null;
}

/** One kind of molecule, as the page lists it. */
export interface Row {
  /** what [ molecules ] calls it */
  name: string;
  /** how many the bead structure has; 0 when there is no bead structure yet */
  molecules: number;
  /** atoms of one */
  atoms: number;
  files: string[];
  notes: string[];
  isBuiltIn: boolean;
}

export interface Trouble {
  file: string;
  why: string;
}

export interface Overview {
  /** file of the bead structure; null when none was given */
  beads: { file: string; count: number } | null;
  rows: Row[];
  /** beads that nothing is known about */
  unknown: Unknown[];
  troubles: Trouble[];
  /** beads that get atoms, beads that are left out, and the atoms there will be */
  known: number;
  left: number;
  atoms: number;
}

/** What `build` needs; it stays where it was made, because the molecules are told apart by being the same object. */
export interface Ready {
  file: string;
  structure: Structure;
  found: Found;
  topologies: TopologyFile[];
  texts: Map<string, string>;
}

export interface Looked {
  overview: Overview;
  scene: Scene | null;
  /** null when no bead of the structure is known */
  ready: Ready | null;
}

const isWater = ({ isSolvent, molecule }: Entry) => isSolvent === true && molecule.atoms.length > 1 && molecule.atoms.every(({ element }) => element === "H" || element === "O");

/** Sorts out the files and finds the molecules in the bead structure. */
export function look(files: readonly Given[], target: Target): Looked {
  const sorted = files.map(sortOut);
  const troubles: Trouble[] = sorted.flatMap((one) => (one.is === "ignored" ? [{ file: one.name, why: one.why }] : []));
  const structures = sorted.flatMap((one) => (one.is === "beads" ? [one] : []));
  const given = structures[structures.length - 1];
  for (const { name } of structures.slice(0, -1)) troubles.push({ file: name, why: `${given.name} came after it and is the bead structure now.` });

  const topologyFiles = sorted.flatMap((one) => (one.is === "topology" ? [one] : []));
  const pool: Pool = {
    atoms: sorted.flatMap((one) => (one.is === "atoms" ? [{ name: one.name, molecule: one.molecule }] : [])),
    maps: sorted.flatMap((one) => (one.is === "map" ? [{ name: one.name, map: one.map }] : [])),
    topologies: topologyFiles.flatMap(({ name, topologies }) => topologies.map((topology) => ({ name, topology }))),
  };
  const { made, missing } = entriesFrom(pool);
  troubles.push(...missing.map(({ name, why }) => ({ file: name, why })));
  const used = new Set(made.flatMap((one) => one.files));
  for (const { name } of pool.maps) if (!used.has(name)) troubles.push({ file: name, why: "No structure with all atoms was given that this map fits." });
  const own = made.map((one) => one.entry);
  const ready = builtIn(TARGETS[target].naming);
  const builtInNames = new Set(ready.map(({ topology }) => topology.name));
  for (const { name, topology } of pool.topologies) {
    if (topology.atoms.length < 2 || builtInNames.has(topology.name) || made.some((one) => one.files.includes(name) && one.entry.molecule.name === topology.name)) continue;
    troubles.push({ file: name, why: `It holds ${topology.name}, but a topology has no positions. Bring a structure of ${topology.name} with all its atoms as well (.pdb, .gro, .mol2 or .sdf).` });
  }

  const rowOf = (entry: Entry, molecules: number, more: Pick<Row, "files" | "notes" | "isBuiltIn">): Row => ({ name: entry.topology.name, molecules: molecules * entry.topology.count, atoms: entry.molecule.atoms.length / entry.topology.count, ...more });
  if (!given) {
    const rows = made.map(({ entry, files: from, notes }) => rowOf(entry, 0, { files: from, notes, isBuiltIn: false }));
    return { overview: { beads: null, rows, unknown: [], troubles, known: 0, left: 0, atoms: 0 }, scene: null, ready: null };
  }

  const { structure } = given;
  const found = findMolecules(structure, [...own, ...ready]);
  const counts = new Map<Entry, number>();
  for (const { kind } of found.copies) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const rows: Row[] = [];
  for (const { entry, files: from, notes } of made) {
    const count = counts.get(entry) ?? 0;
    if (count > 0) rows.push(rowOf(entry, count, { files: from, notes, isBuiltIn: false }));
    else {
      const residues = [...new Set(entry.residues.filter((name) => name !== ""))];
      troubles.push({ file: from[0], why: `No molecule in ${given.name} has its beads: ${some(entry.beads.map(({ name }) => name))}${residues.length > 0 ? `, in the residue ${residues.join(" ")}` : ""}.` });
    }
  }
  for (const entry of ready) {
    const count = counts.get(entry) ?? 0;
    if (count === 0) continue;
    const row = rows.find(({ name, isBuiltIn }) => isBuiltIn && name === entry.topology.name);
    if (row) row.molecules += count * entry.topology.count;
    else rows.push(rowOf(entry, count, { files: [], notes: [], isBuiltIn: true }));
  }

  const known = found.copies.reduce((sum, { kind }) => sum + kind.beads.length, 0);
  const atoms = found.copies.reduce((sum, { kind }) => sum + kind.molecule.atoms.length, 0);
  const overview: Overview = { beads: { file: given.name, count: structure.atoms.length }, rows, unknown: found.unknown, troubles, known, left: structure.atoms.length - known, atoms };
  const texts = new Map(files.map(({ name, text }) => [name, text]));
  return {
    overview,
    scene: sceneOf(structure, found, null),
    ready: known > 0 ? { file: given.name, structure, found, topologies: topologyFiles.map(({ name, parts }) => ({ name, parts })), texts } : null,
  };
}

const some = (names: readonly string[]) => `${names.slice(0, 8).join(" ")}${names.length > 8 ? " …" : ""}`;

interface Drawn {
  heavy: number[];
  element: number[];
  bonds: [number, number][];
  /** the bead each atom comes out of: the one it counts most for */
  beadOf: number[];
  elements: number[];
}

const drawn = new WeakMap<Entry, Drawn>();

function drawnOf(kind: Entry): Drawn {
  let one = drawn.get(kind);
  if (!one) {
    const elements = kind.molecule.atoms.map(({ element }) => numberOf(element));
    const share = new Float64Array(elements.length).fill(-1);
    const beadOf = new Array<number>(elements.length).fill(0);
    kind.beads.forEach(({ atoms, shares }, b) => atoms.forEach((a, k) => {
      if (shares[k] <= share[a]) return;
      share[a] = shares[k];
      beadOf[a] = b;
    }));
    const heavyOf = kind.beads.map(({ atoms }) => atoms.map((a) => elements[a]).filter((element) => element !== 1));
    one = {
      heavy: heavyOf.map((own) => Math.min(255, own.length)),
      element: heavyOf.map((own) => (own.length > 0 ? tellingElement(own) : 6)),
      bonds: joined(kind).flatMap((next, b) => next.filter((c) => c > b).map((c) => [b, c] as [number, number])),
      beadOf,
      elements,
    };
    drawn.set(kind, one);
  }
  return one;
}

/** The picture of the beads, and of the atoms once they are placed. */
export function sceneOf(structure: Structure, { copies }: Found, placed: Placed | null): Scene {
  const count = structure.atoms.length;
  const beads: Scene["beads"] = { positions: Float32Array.from(structure.positions), heavy: new Uint8Array(count), element: new Uint8Array(count), molecule: new Int32Array(count).fill(-1), water: new Uint8Array(count), bonds: new Uint32Array(0) };
  const bonds: number[] = [];
  copies.forEach(({ kind, beads: own, at }, m) => {
    const { heavy, element, bonds: joins } = drawnOf(kind);
    beads.positions.set(own, 3 * at);
    beads.heavy.set(heavy, at);
    beads.element.set(element, at);
    beads.molecule.fill(m, at, at + kind.beads.length);
    if (isWater(kind)) beads.water.fill(1, at, at + kind.beads.length);
    for (const [b, c] of joins) bonds.push(at + b, at + c);
  });
  beads.bonds = Uint32Array.from(bonds);
  if (!placed) return { box: structure.box, beads, atoms: null };

  const total = placed.positions.length / 3;
  const atoms: NonNullable<Scene["atoms"]> = { positions: Float32Array.from(placed.positions), element: new Uint8Array(total), bead: new Uint32Array(total), bonds: new Uint32Array(0) };
  const between: number[] = [];
  copies.forEach(({ kind, at }, m) => {
    const first = placed.first[m];
    const { elements, beadOf } = drawnOf(kind);
    atoms.element.set(elements, first);
    beadOf.forEach((b, a) => (atoms.bead[first + a] = at + b));
    for (const [i, j] of kind.molecule.bonds) between.push(first + i, first + j);
  });
  atoms.bonds = Uint32Array.from(between);
  return { box: structure.box, beads, atoms };
}

export interface Built {
  scene: Scene;
  report: Report;
  /** the same checks by molecule: a row for each name, and the molecules that need a look */
  molecules: Breakdown;
  /** the files to take home, by name */
  files: Record<string, string>;
  /** what the topology still needs from the person, a sentence each */
  open: string[];
  atoms: number;
  /** beads that got no atoms */
  left: number;
}

/** Places the atoms on the beads that are known; this is what takes time. Automatically retries ring-threaded molecules. */
export function settle({ structure, found }: Ready, seed: number, progress?: (done: number) => void): { placed: Placed; report: Report; each: Each } {
  let bestPlaced = place(found.copies, structure.box, { seed, progress: progress && ((done) => progress(0.9 * done)) });
  progress?.(0.9);
  let { report: bestReport, each: bestEach } = inspect(found.copies, bestPlaced, structure.box);
  if (bestReport.threaded.bonds > 0) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const bad: number[] = [];
      for (let m = 0; m < bestEach.threaded.length; m++) {
        if (bestEach.threaded[m] > 0) bad.push(m);
      }
      if (!bad.length) break;
      const cand = reseedMolecules(found.copies, bestPlaced, structure.box, bad, seed + 1009 * attempt);
      const candRes = inspect(found.copies, cand, structure.box);
      if (
        candRes.report.threaded.bonds < bestReport.threaded.bonds &&
        candRes.report.hands.wrong <= bestReport.hands.wrong &&
        candRes.report.doubles.wrong <= bestReport.doubles.wrong
      ) {
        bestPlaced = cand;
        bestReport = candRes.report;
        bestEach = candRes.each;
      }
      if (bestReport.threaded.bonds === 0) break;
    }
  }
  progress?.(1);
  return { placed: bestPlaced, report: bestReport, each: bestEach };
}

/** Writes the files for atoms that are placed. `temperature` is K. */
export function finish({ file, structure, found, topologies, texts }: Ready, { placed, report, each }: { placed: Placed; report: Report; each: Each }, target: Target, temperature: number): Built {
  const title = `${structure.title || bare(file)}: all atoms, placed by Barback`;
  const { structure: whole, lines, where } = assemble(found.copies, placed, structure.box, title);
  const molecules = breakdown(found.copies.map(({ kind }, m) => ({ name: kind.topology.name, holds: kind.topology.count, ...where[m] })), each);
  const { text, includes, open } = topologyText(title, lines, topologies);
  const files: Record<string, string> = { "atoms.gro": writeGro(whole), "topol.top": text, ...relaxFiles(TARGETS[target].family, temperature) };
  // What the topology includes goes along, so that the folder is complete
  for (const name of includes) files[name] = texts.get(name)!;
  const known = found.copies.reduce((sum, { kind }) => sum + kind.beads.length, 0);
  return { scene: sceneOf(structure, found, placed), report, molecules, files, open, atoms: whole.atoms.length, left: structure.atoms.length - known };
}
