/**
 * What the bead types of Martini 3 stand for: family, level, labels and size in words, with the numbers behind them and
 * the published beads that have them. The page, the command line and the MCP server all explain a type from here.
 *
 * The numbers and what is said about the labels are read off the interaction table of the force field,
 * martini_v3.0.0.itp, and the groups named for a level are the ones its published beads are made of.
 * scripts/check_guide.ts goes through all of it again.
 */
import { splitType } from "./typing";

export type Family = "P" | "N" | "C" | "X" | "Q" | "D";

export const FAMILIES: Record<Family, { name: string; words: string }> = {
  P: { name: "Polar", words: "Held by water much more than by oil: alcohols, amides, acids." },
  N: { name: "Intermediate", words: "Between water and oil: ethers, esters, ketones, amines, nitrogen in rings." },
  C: { name: "Apolar", words: "Held by oil more than by water: alkyl chains, aromatic carbon, sulfur." },
  X: { name: "Halogen", words: "Carbon with fluorine, chlorine, bromine or iodine." },
  Q: { name: "Charged", words: "One charge. The level says how tightly the ion holds its water." },
  D: { name: "Divalent", words: "Two charges on one bead." },
};

export interface Level {
  /** family and number, such as N4 */
  id: string;
  family: Family;
  /** the chemical groups its published beads are made of */
  words: string;
  /** depth of the attraction (kJ/mol) between a regular bead of this level and water (W), and a carbon chain (C1) */
  water: number;
  oil: number;
}

const level = (id: string, water: number, oil: number, words: string): Level => ({ id, family: id[0] as Family, words, water, oil });

/** From the most polar level to the least within each family. */
export const LEVELS: Level[] = [
  level("P6", 4.75, 2.12, "The most polar level. None of the published models here uses it."),
  level("P5", 4.75, 2.44, "Primary amides, as in the side chains of asparagine and glutamine."),
  level("P4", 4.52, 2.44, "Two alcohols next to each other, as in sugars."),
  level("P3", 4.33, 2.44, "Amides inside a chain or a ring."),
  level("P2", 4.33, 2.62, "Amides in peptides and next to rings, carbamates."),
  level("P1", 4.14, 2.62, "Alcohols; C=O and NH2 on the rings of nucleobases."),
  level("N6", 4.14, 2.79, "Phenols, alcohols on a ring, amines, the nitrogen of pyridine."),
  level("N5", 3.95, 2.79, "Ketones and aldehydes, bare nitrogen and NH inside rings, acetals."),
  level("N4", 3.7, 2.79, "Esters, the oxygen side of a sugar ring, acetyl groups on a ring."),
  level("N3", 3.7, 2.96, "Ethers, nitro groups, tertiary amines, some ring nitrogens."),
  level("N2", 3.29, 2.96, "Oxygen on or in an aromatic ring: aryl ethers and furan."),
  level("N1", 3.04, 2.96, "Nitrogen that carries carbon only: N-methyl groups, the ring nitrogen that holds a sugar."),
  level("C6", 2.78, 2.96, "Sulfides, thiols, the sulfur of thiophene, the middle of the purine rings."),
  level("C5", 2.56, 3.07, "Aromatic carbon, as in benzene."),
  level("C4", 2.42, 3.07, "Alkenes, and a methyl group on an aromatic ring."),
  level("C3", 2.42, 3.39, "Rings of CH2, ethyl groups, the carbons of a sugar ring."),
  level("C2", 2.3, 3.52, "Branched chains, and short ones next to something polar."),
  level("C1", 2.06, 3.39, "Straight alkyl chains, as in butane."),
  level("X4", 2.78, 2.96, "CF3 groups."),
  level("X3", 2.56, 3.24, "Chlorine on carbon."),
  level("X2", 2.56, 3.24, "Bromine on a ring; chloroform."),
  level("X1", 2.3, 3.24, "Iodine on a ring; carbon tetrachloride."),
  level("Q5", 6.34, 2.05, "Small ions that hold water tightly: carboxylate, phosphate."),
  level("Q4", 5.96, 2.14, "Ammonium groups, NH3+."),
  level("Q3", 5.69, 2.31, "Guanidinium and other charged nitrogens."),
  level("Q2", 5.45, 2.37, "Quaternary ammonium, as in choline, and protonated tertiary amines."),
  level("Q1", 5.22, 2.58, "Large, soft ions such as sulfonium."),
  level("D", 7.6, 1.96, "Phosphate at the end of a chain, with two charges."),
];

export interface Label {
  letter: string;
  name: string;
  words: string;
}

/** The letters behind the level. "h" and "r" can follow another letter, as in SN4ar. */
export const LABELS: Label[] = [
  { letter: "a", name: "hydrogen bond acceptor", words: "Held less by other acceptors, by electron-rich beads and by anions, more by cations." },
  { letter: "d", name: "hydrogen bond donor", words: "Held less by other donors, by electron-poor beads and by cations." },
  { letter: "e", name: "electron-rich", words: "A ring that gives electrons. Held less by acceptors, by other electron-rich beads and by anions." },
  { letter: "v", name: "electron-poor", words: "A ring that lacks electrons (a vacancy). Held less by donors, by other electron-poor beads and by cations." },
  { letter: "h", name: "stronger with its own kind", words: "The attraction between two beads of this type is raised; all others stay as they are." },
  { letter: "r", name: "weaker with its own kind", words: "The attraction between two beads of this type is lowered; all others stay as they are." },
  { letter: "q", name: "partial charge", words: "For groups that carry part of a charge: held more strongly by everything." },
  { letter: "p", name: "positive ion", words: "On Q beads. Held more by acceptors, less by donors and by electron-poor beads." },
  { letter: "n", name: "negative ion", words: "On Q beads. Held more by donors, less by acceptors and by electron-rich beads." },
];

export interface Size {
  letter: "R" | "S" | "T";
  name: string;
  words: string;
  /** heavy atoms it usually stands for */
  atoms: number;
  /** default mass (u) */
  mass: number;
  /** distance (nm) at which two such beads start to push each other away */
  sigma: number;
}

export const SIZES: Size[] = [
  { letter: "R", name: "Regular", words: "About four heavy atoms. Written without a letter: N4, not RN4.", atoms: 4, mass: 72, sigma: 0.47 },
  { letter: "S", name: "Small", words: "About three heavy atoms, and pieces of rings.", atoms: 3, mass: 54, sigma: 0.41 },
  { letter: "T", name: "Tiny", words: "About two heavy atoms, most of all in flat rings.", atoms: 2, mass: 36, sigma: 0.34 },
];

export interface Explained {
  type: string;
  size: Size;
  family: { letter: Family; name: string; words: string };
  level: Level;
  labels: Label[];
}

/** A type taken apart: SN4ar is small, intermediate at level 4, an acceptor, and weaker with its own kind. */
export function explainType(type: string): Explained {
  const { size, family, level: number, labels } = splitType(type);
  const id = `${family}${number || ""}`;
  const found = LEVELS.find((l) => l.id === id);
  if (!found) throw new Error(`"${type}" is not a type for the beads of a molecule`);
  return {
    type,
    size: SIZES.find((s) => s.letter === size)!,
    family: { letter: found.family, ...FAMILIES[found.family] },
    level: found,
    labels: [...labels].map((letter) => {
      const label = LABELS.find((l) => l.letter === letter);
      if (!label) throw new Error(`"${type}": Martini 3 has no label "${letter}"`);
      return label;
    }),
  };
}
