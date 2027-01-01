/** The published Martini 3 models that ship with the app (built by scripts/build_library.py). */
import data from "../data/library.json";
import type { Bond } from "./graph";
import { perceive, type Chem } from "./perceive";

export type SourceKey = "sm" | "met" | "sol" | "lip" | "ste" | "aa";

export interface Source {
  title: string;
  url: string;
  commit: string;
  licence: string;
  cite: string;
  doi: string;
}

export interface LibraryBead {
  type: string;
  /** heavy atoms, 0-based; an atom in two beads is shared */
  atoms: number[];
  /** atoms of the bead without weight in its position */
  w0: number[];
  /** atoms whose hydrogens have no weight in its position */
  h0: number[];
  /** for a bead without atoms: the beads whose centre it marks */
  centreOf: number[];
  /** the published topology writes this bead as a virtual site */
  site?: boolean;
}

export interface LibraryMolecule {
  id: string;
  name: string;
  src: SourceKey;
  smiles: string;
  /** the published topology, as a path in the repository of its source; missing when the source has none for it */
  file?: string;
  chem: Chem;
  beads: LibraryBead[];
  /** experimental octanol-water log P and where it is from */
  logPexp?: number;
  ref?: string;
  /** published CG free energy of transfer, kJ/mol, and its error */
  dGcg?: number;
  dGcgErr?: number;
  /** published SASA of the CG and the mapped atomistic model, nm^2 */
  sasaCG?: number;
  sasaAA?: number;
}

type RawBead = [string, number[]] | [string, number[], { w0?: number[]; h0?: number[]; c?: number[]; v?: 1 }];
type RawMolecule = Omit<LibraryMolecule, "chem" | "beads"> & { atoms: [string, number][]; bonds: Bond[]; beads: RawBead[] };

export const SOURCES = data.sources as Record<SourceKey, Source>;

let cache: LibraryMolecule[] | null = null;

export function library(): LibraryMolecule[] {
  cache ??= (data.molecules as unknown as RawMolecule[]).map(({ atoms, bonds, beads, ...rest }) => ({
    ...rest,
    chem: perceive({ atoms: atoms.map(([el, nH]) => ({ el, nH })), bonds }),
    beads: beads.map(([type, members, note]) => ({ type, atoms: members, w0: note?.w0 ?? [], h0: note?.h0 ?? [], centreOf: note?.c ?? [], site: !!note?.v || !members.length })),
  }));
  return cache;
}

/** One line of the list of published models. */
export interface CatalogueEntry {
  key: string;
  id: string;
  name: string;
  src: SourceKey;
  beads: number;
}

export const keyOf = (m: Pick<LibraryMolecule, "src" | "id">): string => `${m.src}:${m.id}`;

export function catalogue(): CatalogueEntry[] {
  return library().map((m) => ({ key: keyOf(m), id: m.id, name: m.name, src: m.src, beads: m.beads.length }));
}

/** Address of the published topology at the commit it was read from, or null when the source has no file for it. */
export function topologyUrl(m: Pick<LibraryMolecule, "src" | "file">): string | null {
  return m.file ? `${SOURCES[m.src].url}/blob/${SOURCES[m.src].commit}/${m.file.split("/").map(encodeURIComponent).join("/")}` : null;
}
