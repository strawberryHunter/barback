/** Sorts out the files a person brings: the bead structure, and for each molecule a structure, a map and perhaps a topology. */
import { readGro, type Structure } from "./gro";
import { readMap, type BeadMap } from "./map";
import { readStructure } from "../formats/structure";
import { formula, matchOf, moleculeFrom, renumber, topologyFrom, type Topology } from "./molecule";
import type { Molecule } from "./shape";
import { beadsOf, entryOf, type Entry } from "./system";

export interface Given {
  name: string;
  text: string;
}

export type Sorted =
  | { is: "beads"; name: string; structure: Structure }
  | { is: "atoms"; name: string; molecule: Molecule }
  | { is: "map"; name: string; map: BeadMap }
  | { is: "topology"; name: string; topologies: Topology[]; parts: Parts }
  /** `why` is a full sentence for the person */
  | { is: "ignored"; name: string; why: string };

const ending = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
/** The name of a file without its folder and ending. */
export const bare = (name: string) => name.slice(name.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");

const STRUCTURES = ["gro", "pdb", "ent", "mol2", "sdf", "mol", "xyz"];
export const READS = "a .gro file of beads, and for each molecule a structure with all atoms (.pdb, .gro, .mol2, .sdf), its .map file and, if you have it, its .itp file";

export function sortOut({ name, text }: Given): Sorted {
  const kind = ending(name);
  try {
    if (kind === "map") return { is: "map", name, map: readMap(text) };
    if (kind === "itp" || kind === "top") {
      const topologies = topologiesIn(text);
      const parts = partsOf(text);
      if (topologies.length > 0 || parts.molecules.length > 0 || parts.hasDefaults) return { is: "topology", name, topologies, parts };
      return { is: "ignored", name, why: "It holds no molecule with all its atoms. A topology of beads is not needed here." };
    }
    if (kind === "gro") {
      const structure = readGro(text);
      if (!looksLikeAtoms(structure)) return { is: "beads", name, structure };
    }
    if (STRUCTURES.includes(kind)) return { is: "atoms", name, molecule: moleculeFrom(readStructure(text, name), name) };
  } catch (error) {
    // Shown to the person next to the name of the file
    return { is: "ignored", name, why: error instanceof Error ? error.message : String(error) };
  }
  return { is: "ignored", name, why: `This page reads ${READS}.` };
}

/** nm; bonded atoms are closer than this, beads are not */
const BOND = 0.17;

/** Whether most particles have another one a bond away. Bonded atoms are close in the file as well. */
export function looksLikeAtoms({ atoms, positions }: Pick<Structure, "atoms" | "positions">): boolean {
  const count = atoms.length;
  const step = Math.max(1, Math.floor(count / 300));
  let [asked, bonded] = [0, 0];
  for (let i = 0; i < count; i += step) {
    asked++;
    for (let j = Math.max(0, i - 200); j < Math.min(count, i + 200); j++) {
      if (j === i || Math.hypot(positions[3 * i] - positions[3 * j], positions[3 * i + 1] - positions[3 * j + 1], positions[3 * i + 2] - positions[3 * j + 2]) > BOND) continue;
      bonded++;
      break;
    }
  }
  return bonded > asked / 2;
}

/** The molecules of a topology file that are made of atoms. */
export function topologiesIn(text: string): Topology[] {
  const parts = text.split(/^(?=[ \t]*\[\s*moleculetype\s*\])/im).filter((part) => /^\s*\[\s*moleculetype\s*\]/i.test(part));
  return parts.flatMap((part) => (isOfBeads(part) ? [] : [topologyFrom(part)]));
}

/** u; a bead weighs 36 or more, and nothing in such a molecule is as light as hydrogen */
const BEAD_MASS = 30;

/** Whether one [ moleculetype ] is made of beads: no masses at all, or heavy particles only. */
export function isOfBeads(part: string): boolean {
  const masses: number[] = [];
  let section = "";
  for (const raw of part.split(/\r?\n/)) {
    const line = raw.split(";")[0].trim();
    const head = /^\[\s*(\S+)\s*\]/.exec(line);
    if (head) section = head[1].toLowerCase();
    else if (section === "atoms" && line !== "" && !line.startsWith("#")) {
      const mass = Number(line.split(/\s+/)[7]);
      if (!Number.isFinite(mass)) return true;
      masses.push(mass);
    }
  }
  return masses.length > 0 && masses.every((mass) => mass > 2.5) && masses.reduce((sum, mass) => sum + mass, 0) / masses.length >= BEAD_MASS;
}

/** u; ions of one atom, which are as heavy as a bead */
const ION_MASSES = [22.99, 24.305, 35.45, 39.098, 40.078];

/** What a topology file can give to a system of atoms. */
export interface Parts {
  /** its molecules that are made of atoms, by name */
  molecules: string[];
  /** it starts a force field */
  hasDefaults: boolean;
  /** it holds types of atoms or bonds, which have to come before every molecule */
  hasTypes: boolean;
  /** it is the topology of a whole system and cannot go into another */
  isSystem: boolean;
}

export function partsOf(text: string): Parts {
  const has = (names: string) => new RegExp(`^[ \\t]*\\[\\s*(${names})\\s*\\]`, "im").test(text);
  const molecules = text.split(/^(?=[ \t]*\[\s*moleculetype\s*\])/im).flatMap((part) => {
    const lines = part.split(/\r?\n/).map((line) => line.split(";")[0].trim()).filter((line) => line !== "" && !line.startsWith("#"));
    if (!/^\[\s*moleculetype\s*\]/i.test(lines[0] ?? "") || lines.length < 2) return [];
    const atoms = lines.slice(lines.findIndex((line) => /^\[\s*atoms\s*\]/i.test(line)) + 1);
    const end = atoms.findIndex((line) => line.startsWith("["));
    const masses = (end < 0 ? atoms : atoms.slice(0, end)).map((line) => Number(line.split(/\s+/)[7]));
    const isIon = masses.length === 1 && ION_MASSES.some((mass) => Math.abs(mass - masses[0]) < 0.3);
    return isOfBeads(part) && !isIon ? [] : [lines[1].split(/\s+/)[0]];
  });
  return { molecules, hasDefaults: has("defaults"), hasTypes: has("atomtypes|bondtypes|pairtypes|angletypes|dihedraltypes|constrainttypes|nonbond_params|cmaptypes"), isSystem: has("system|molecules") };
}

/** Everything a person has brought for the molecules so far. */
export interface Pool {
  atoms: { name: string; molecule: Molecule }[];
  maps: { name: string; map: BeadMap }[];
  topologies: { name: string; topology: Topology }[];
}

export interface Made {
  entry: Entry;
  /** names of the files it is made of */
  files: string[];
  /** what the person should know about it, full sentences */
  notes: string[];
}

export interface Missing {
  /** name of the structure file */
  name: string;
  why: string;
}

const heavy = ({ atoms }: Pick<Molecule, "atoms">) => formula(atoms.filter(({ element }) => element !== "H"));

/**
 * Puts the files together: every structure looks for its topology by its atoms and bonds, and for its map. `bundled` are
 * maps that come with the page; those of the person go first.
 */
export function entriesFrom(pool: Pool, bundled: readonly BeadMap[] = []): { made: Made[]; missing: Missing[] } {
  const maps = [...pool.maps.map(({ map }) => map), ...bundled];
  const made: Made[] = [];
  const missing: Missing[] = [];
  for (const { name, molecule } of pool.atoms) {
    const files = [name];
    const notes: string[] = [];
    let fit: { name: string; topology: Topology; from: number[] } | null = null;
    for (const { name: file, topology } of pool.topologies) {
      if (topology.atoms.length > molecule.atoms.length || heavy(topology) !== heavy(molecule)) continue;
      const from = matchOf(topology, molecule);
      if (!from) continue;
      fit = { name: file, topology, from };
      break;
    }
    // In the order of the topology, and in the order of the structure: a map may count the atoms either way
    const inOrder = fit && { name: fit.topology.name, atoms: fit.topology.atoms, bonds: fit.topology.bonds, positions: Float64Array.from(fit.from.flatMap((k) => [...molecule.positions.subarray(3 * k, 3 * k + 3)])) };
    const asGiven = { ...molecule, name: oneName(molecule, name) };
    const tries: (ReturnType<typeof beadsOf> & { molecule: Molecule; isGiven: boolean })[] = [];
    let why = "";
    for (const one of inOrder ? [inOrder, asGiven] : [asGiven]) {
      try {
        tries.push({ ...beadsOf(one, maps), molecule: one, isGiven: one === asGiven });
      } catch (error) {
        // Told to the person when no way works
        why ||= error instanceof Error ? error.message : String(error);
      }
    }
    if (tries.length === 0) {
      missing.push({ name, why });
      continue;
    }
    const best = tries.reduce((a, b) => (b.named >= a.named ? b : a));
    files.push(...pool.maps.filter(({ map }) => best.used.includes(map)).map((given) => given.name));
    const beads = best.isGiven && fit ? renumber(best.beads, fit.from) : best.beads;
    const entry = entryOf(inOrder ?? asGiven, beads, best.residues);
    if (fit) {
      files.push(fit.name);
      const leftOut = molecule.atoms.length - fit.topology.atoms.length;
      if (leftOut > 0) notes.push(`${leftOut} ${leftOut === 1 ? "hydrogen" : "hydrogens"} of ${name} ${leftOut === 1 ? "is" : "are"} not in the topology and ${leftOut === 1 ? "was" : "were"} left out.`);
    } else {
      notes.push(`Without a topology the atoms keep the order and the names of ${name}.`);
    }
    made.push({ entry, files, notes });
  }
  return { made, missing };
}

/** What a molecule without a topology is called: as its residue, if it has only one, or as its file. */
function oneName({ atoms }: Molecule, file: string): string {
  const residues = new Set(atoms.map(({ residue }) => residue));
  const [only] = residues;
  return (residues.size === 1 && only !== file && only !== "" ? only : bare(file)).replace(/[^\w+-]/g, "_");
}
