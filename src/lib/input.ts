/**
 * From a structure file to molecules ready for mapping: bonds where the file has none, hydrogen counts where the
 * file has no hydrogens, water and ions set aside, a polymer told apart from the small molecules around it.
 * Positions are Angstrom throughout.
 */
import { bridges, components, neighbours, type Bond } from "./graph";
import { perceive, type Chem } from "./perceive";
import type { RawAtom, RawStructure } from "./formats/structure";

/** Covalent radii (Angstrom), Cordero et al., Dalton Trans. 2008, 2832; single-bond values. */
export const COVALENT: Record<string, number> = {
  H: 0.31, He: 0.28, Li: 1.28, Be: 0.96, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57, Ne: 0.58,
  Na: 1.66, Mg: 1.41, Al: 1.21, Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, Ar: 1.06, K: 2.03, Ca: 1.76,
  Mn: 1.39, Fe: 1.32, Co: 1.26, Ni: 1.24, Cu: 1.32, Zn: 1.22, Se: 1.2, Br: 1.2, Ag: 1.45, Cd: 1.44,
  Sn: 1.39, Te: 1.38, I: 1.39, Pt: 1.36, Au: 1.36, Hg: 1.32, Pb: 1.46,
};

/** Usual number of bonds (including hydrogens) of a neutral atom; a charge changes it by its sign. */
const VALENCE: Record<string, number> = { H: 1, B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Se: 2, Br: 1, I: 1 };

/**
 * Lengths (Angstrom) at which a bond becomes a double and a triple bond: half way between the usual lengths of
 * the two orders, except C-N and N-N, where the border is set at 1.355 and 1.35 so that the N-H nitrogen of
 * pyrrole, imidazole and indole (1.37) stays single while the nitrogen of pyridine (1.34) does not.
 * Only pairs that need telling apart are listed.
 */
const BORDER: Record<string, [number, number?]> = {
  "C-C": [1.44, 1.27], "C-N": [1.355, 1.22], "C-O": [1.33], "C-S": [1.75],
  "N-N": [1.35, 1.19], "N-O": [1.3], "N-S": [1.63], "O-P": [1.56],
  "O-S": [1.5], "C-P": [1.75], "C-Se": [1.85], "O-Se": [1.66], "P-S": [2.0],
  "S-S": [1.97],
};

const pair = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/**
 * How many bonds above one a bond looks like, from its length: 0, 1 or 2. A pair that is not in the table, or a
 * missing position, gives 0.
 */
export function extraBonds(elA: string, elB: string, distance: number): number {
  const border = BORDER[pair(elA, elB)];
  if (!border || !(distance > 0)) return 0;
  const [two, three] = border;
  if (three !== undefined && distance < three) return 2;
  return distance < two ? 1 : 0;
}

/** How much shorter than the double-bond border a bond is (Angstrom); negative for a single bond. */
function margin(elA: string, elB: string, distance: number): number {
  const border = BORDER[pair(elA, elB)];
  return border && distance > 0 ? border[0] - distance : -Infinity;
}

/**
 * A bond shorter than the border by HARD (Angstrom) is a double bond of both its atoms. A bond outside a ring
 * that only just passes the border is one only when the other atom has no bond that is better by more than TIE:
 * this keeps the C-N bond of an amide (1.35 A, next to a C=O of 1.23 A) single. Bonds inside a ring are left
 * alone, because the ring bonds of pyridine are just as short.
 */
const HARD = 0.03;
const TIE = 0.02;

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Bonds from the positions: two atoms are bonded when they are closer than `slack` times the sum of their
 * covalent radii. Hydrogen pairs are never bonded. A grid keeps it linear in the number of atoms.
 */
export function bondsFromDistance(atoms: readonly RawAtom[], slack = 1.25): Bond[] {
  const radius = atoms.map((a) => {
    const r = COVALENT[a.el];
    if (r === undefined) throw new Error(`no covalent radius for element ${a.el}`);
    return r;
  });
  const cell = slack * 2 * Math.max(...radius);
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const grid = new Map<string, number[]>();
  atoms.forEach((a, i) => {
    const k = key(Math.floor(a.xyz[0] / cell), Math.floor(a.xyz[1] / cell), Math.floor(a.xyz[2] / cell));
    grid.set(k, [...(grid.get(k) ?? []), i]);
  });
  const out: Bond[] = [];
  atoms.forEach((a, i) => {
    const [cx, cy, cz] = a.xyz.map((v) => Math.floor(v / cell));
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(key(cx + dx, cy + dy, cz + dz)) ?? []) {
            if (j <= i || (a.el === "H" && atoms[j].el === "H")) continue;
            if (distance(a.xyz, atoms[j].xyz) < slack * (radius[i] + radius[j])) out.push([i, j]);
          }
  });
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/**
 * Hydrogens per heavy atom when the file has none: the free valence of the atom, less the bonds it makes above
 * one. A bond shorter than half way to the double-bond length counts for one, a bond near the triple-bond
 * length for two; of several short bonds at one atom only the longest counts, because an atom in an aromatic
 * ring, a carboxylate or a nitro group has two short bonds but only one double bond. Benzene so gets one
 * hydrogen per carbon, cyclohexane two, a carbonyl carbon none, an alkyne carbon none. Cumulenes (C=C=C) and
 * other atoms with two real double bonds come out with one hydrogen too many.
 */
export function hydrogensFromValence(atoms: readonly RawAtom[], bonds: readonly Bond[]): number[] {
  const nbr = neighbours(atoms.length, bonds);
  // the shortest bond of each atom, measured against the border: an atom makes its double bond there
  const best = atoms.map((a, i) => Math.max(-Infinity, ...nbr[i].map((j) => margin(a.el, atoms[j].el, distance(a.xyz, atoms[j].xyz)))));
  const bridge = bridges(nbr);
  return atoms.map((a, i) => {
    const valence = VALENCE[a.el];
    if (valence === undefined) return 0; // metals and ions carry no hydrogens here
    const free = Math.max(0, valence + (a.el === "O" || a.el === "S" ? -Math.abs(a.q) : a.q) - nbr[i].length);
    const short = Math.max(
      0,
      ...nbr[i].map((j) => {
        const d = distance(a.xyz, atoms[j].xyz);
        const m = margin(a.el, atoms[j].el, d);
        const loose = bridge.has(i < j ? `${i}-${j}` : `${j}-${i}`) && m < HARD && best[j] - m > TIE;
        return loose ? 0 : extraBonds(a.el, atoms[j].el, d);
      }),
    );
    return Math.max(0, free - Math.min(short, free));
  });
}

/**
 * Nitrogens that would be protonated if the molecule carried a charge: with three bonds and no hydrogen they
 * look the same in a file without hydrogens, so the reader cannot tell an amine from an ammonium.
 */
export function ambiguousNitrogens(atoms: readonly RawAtom[], bonds: readonly Bond[], counts: readonly number[]): number[] {
  const nbr = neighbours(atoms.length, bonds);
  return atoms.flatMap((a, i) => (a.el === "N" && !counts[i] && !a.q && nbr[i].length === 3 && nbr[i].every((j) => atoms[j].el === "C") ? [i] : []));
}

export type Kind = "molecule" | "solvent" | "polymer";

export interface InputMolecule {
  name: string;
  kind: Kind;
  chem: Chem;
  /** the atoms of the file that belong to it, heavy atoms first in the order of `chem` */
  heavy: number[];
  /** the hydrogens of each heavy atom, as atoms of the file */
  hydrogens: number[][];
  /** position of each heavy atom (Angstrom); empty when the file holds none */
  xyz: [number, number, number][];
  notes: string[];
}

export interface Prepared {
  molecules: InputMolecule[];
  notes: string[];
}

const SOLVENT = new Set("HOH SOL WAT TIP TIP3 TIP4 TP3 T3P SPC W WAT2 DOD D2O NA NA+ SOD CL CL- CLA K K+ POT MG MG2 CA CA2 CAL ZN ZN2 FE FE2 FE3 MN BR IOD I LI CS RB SO4 PO4 ACT ACE EDO GOL PEG DMS MES TRS".split(" "));
const POLYMER = new Set(
  "ALA ARG ASN ASP CYS GLN GLU GLY HIS HID HIE HIP ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL HSD HSE HSP CYX ASH GLH LYN MSE SEC PYL A C G U T DA DC DG DT DU ADE CYT GUA THY URA".split(" "),
);

/** What a group of atoms is: solvent or ion, a piece of protein, DNA or RNA, or a molecule to map. */
function kindOf(atoms: readonly RawAtom[], members: readonly number[]): Kind {
  const residues = new Set(members.map((i) => atoms[i].res.toUpperCase()));
  if (members.every((i) => SOLVENT.has(atoms[i].res.toUpperCase())) && members.length <= 10) return "solvent";
  const standard = [...residues].filter((r) => POLYMER.has(r)).length;
  const numbers = new Set(members.map((i) => atoms[i].resId));
  if (standard && numbers.size >= 2 && standard >= residues.size - 1) return "polymer";
  return "molecule";
}

/**
 * The molecules of a structure file, each as a heavy-atom graph with its chemistry. Bonds come from the file
 * where it has them, from the distances otherwise. Hydrogen counts come from the hydrogens in the file; a file
 * without hydrogens gets them from the valence rule, which is written into the notes.
 */
export function prepare(raw: RawStructure, options: { slack?: number } = {}): Prepared {
  const notes = [...raw.notes];
  const atoms = raw.atoms;
  if (!atoms.length) throw new Error("the file holds no atoms");
  const hasPositions = atoms.some((a) => a.xyz.some((v) => v !== 0));
  let bonds = raw.bonds;
  if (!bonds || !bonds.length) {
    if (!hasPositions) throw new Error("the file holds neither bonds nor positions, so the molecule cannot be built");
    bonds = bondsFromDistance(atoms, options.slack);
    notes.push(`the file holds no bonds: ${bonds.length} were taken from the distances between the atoms`);
  } else if (hasPositions) {
    const nbr0 = neighbours(atoms.length, bonds);
    // a file that lists only some bonds (a PDB with CONECT for the ligand alone) gets the rest from the distances
    const listed = new Set(bonds.map(([i, j]) => `${i}-${j}`));
    const extra = bondsFromDistance(atoms, options.slack).filter(([i, j]) => !listed.has(`${i}-${j}`));
    const whole = components(neighbours(atoms.length, [...bonds, ...extra])).length;
    if (whole < components(nbr0).length) {
      bonds = [...bonds, ...extra].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      notes.push(`${extra.length} bonds that the file does not list were taken from the distances`);
    }
  }
  const nH = atoms.filter((a) => a.el === "H").length;
  const heavyCount = atoms.length - nH;
  const nbr = neighbours(atoms.length, bonds);
  let counts: number[];
  if (nH === 0) {
    counts = hydrogensFromValence(atoms, bonds);
    notes.push("the file holds no hydrogens: their number per atom comes from the free valence and the bond lengths");
    const amines = ambiguousNitrogens(atoms, bonds, counts);
    if (amines.length)
      notes.push(
        `${amines.length} nitrogen${amines.length > 1 ? "s" : ""} with three bonds (${amines.slice(0, 6).map((i) => atoms[i].name || `atom ${i + 1}`).join(" ")}) ` +
          "are read as neutral amines; if your molecule is protonated, use a file with hydrogens",
      );
  } else {
    counts = atoms.map((a, i) => (a.el === "H" ? 0 : nbr[i].filter((j) => atoms[j].el === "H").length));
    const bare = atoms.filter((a, i) => a.el !== "H" && !counts[i] && (VALENCE[a.el] ?? 0) > nbr[i].length).length;
    if (nH < heavyCount / 3) notes.push(`the file holds ${nH} hydrogens for ${heavyCount} other atoms: check that none are missing`);
    else if (bare) notes.push(`${bare} atoms have no hydrogen although their valence leaves room for one`);
  }
  const out: InputMolecule[] = [];
  for (const members of components(nbr)) {
    const heavy = members.filter((i) => atoms[i].el !== "H");
    if (!heavy.length) continue; // a lone hydrogen or a hydrogen molecule
    const index = new Map(heavy.map((a, k) => [a, k]));
    const chem = perceive({
      atoms: heavy.map((i) => ({ el: atoms[i].el, nH: counts[i] })),
      bonds: bonds
        .filter(([i, j]) => index.has(i) && index.has(j))
        .map(([i, j]) => [index.get(i)!, index.get(j)!] as Bond),
    });
    const own: string[] = [];
    if (chem.open.length) own.push(`${chem.open.length} atoms do not reach their usual valence (${chem.open.slice(0, 6).map((i) => `${atoms[heavy[i]].name || atoms[heavy[i]].el}`).join(" ")}): hydrogens may be missing`);
    const residues = [...new Set(heavy.map((i) => atoms[i].res))].filter(Boolean);
    out.push({
      name: (residues.length === 1 ? residues[0] : "") || raw.title || `${heavy.length} atoms`,
      kind: kindOf(atoms, members),
      chem,
      heavy,
      hydrogens: heavy.map((i) => nbr[i].filter((j) => atoms[j].el === "H")),
      xyz: hasPositions ? heavy.map((i) => atoms[i].xyz) : [],
      notes: own,
    });
  }
  out.sort((a, b) => Number(a.kind !== "molecule") - Number(b.kind !== "molecule") || b.chem.atoms.length - a.chem.atoms.length);
  const solvent = out.filter((m) => m.kind === "solvent").length;
  if (solvent) notes.push(`${solvent} water molecules or ions were set aside`);
  for (const p of out.filter((m) => m.kind === "polymer")) notes.push(`${p.name || "a chain"} with ${p.chem.atoms.length} atoms looks like a protein or a nucleic acid: map those with martinize2, not here`);
  return { molecules: out, notes };
}
