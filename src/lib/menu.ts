/**
 * The house list of the first screen: the example molecules as a bar would write them on its menu, each with what it
 * comes to in beads. The counts are checked against the engine by menu.test.ts.
 */
export interface ExampleFile {
  file: string;
  name: string;
  what: string;
  /** heavy atoms in the file, and the beads Barback makes of them */
  atoms: number;
  beads: number;
}

export const EXAMPLES: ExampleFile[] = [
  { file: "ATP.pdb", name: "ATP", what: "charges and virtual sites", atoms: 31, beads: 13 },
  { file: "cholesterol.sdf", name: "Cholesterol", what: "four fused rings and a tail", atoms: 28, beads: 9 },
  { file: "caffeine.pdb", name: "Caffeine", what: "a published model", atoms: 14, beads: 7 },
  { file: "ibuprofen.pdb", name: "Ibuprofen", what: "worked out here", atoms: 15, beads: 6 },
  { file: "ENAPH.pdb", name: "1-Ethylnaphthalene", what: "two fused rings", atoms: 12, beads: 6 },
  { file: "aspirin.sdf", name: "Aspirin", what: "an SDF file from PubChem", atoms: 13, beads: 5 },
];

/** How long the picture takes to go both ways, ms. */
export const POUR = 3600;

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Both ways, once: how far the picture is towards the atoms (1) or the beads (0) at `t`, from 0 at the start to 1 at
 * the end. The atoms gather into their beads, the beads stand for a moment, and the atoms come back as far as `rest`.
 */
export function pour(t: number, rest: number): number {
  const at = Math.min(1, Math.max(0, t));
  if (at < 0.38) return 1 - ease(at / 0.38);
  if (at < 0.56) return 0;
  return rest * ease((at - 0.56) / 0.44);
}
