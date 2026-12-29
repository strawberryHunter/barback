/**
 * The colours of beads and atoms, in one place for the page, the report and the film. A family of bead types keeps its
 * colour everywhere: `fill` for the shape laid over the atoms, `text` for its name on a light ground and `textDark` for
 * its name on a dark one.
 */
import { splitType } from "./typing";

export interface FamilyColour {
  name: string;
  /** the shape laid over the atoms, on a light ground and on a dark one */
  fill: string;
  fillDark: string;
  /** the name of the bead, on a light ground and on a dark one */
  text: string;
  textDark: string;
}

/** Any two of the fills stay apart for normal, red-blind and green-blind eyes; the type is always written next to them. */
export const FAMILY: Record<"P" | "N" | "C" | "X" | "Q" | "D", FamilyColour> = {
  P: { name: "polar", fill: "#2a7de1", fillDark: "#8bbcf5", text: "#1a5aae", textDark: "#8bbcf5" },
  N: { name: "intermediate", fill: "#10bfa9", fillDark: "#58d6c4", text: "#086f61", textDark: "#58d6c4" },
  C: { name: "apolar", fill: "#eaa51a", fillDark: "#f3bd58", text: "#855400", textDark: "#f3bd58" },
  X: { name: "halogen", fill: "#8b2ba5", fillDark: "#d79ae8", text: "#7a2391", textDark: "#d79ae8" },
  Q: { name: "charged", fill: "#d9604f", fillDark: "#f2998b", text: "#a93322", textDark: "#f2998b" },
  D: { name: "divalent", fill: "#4c6712", fillDark: "#b3cc75", text: "#475f12", textDark: "#b3cc75" },
};

export function familyColour(type: string): FamilyColour {
  const { family } = splitType(type);
  const colour = FAMILY[family as keyof typeof FAMILY];
  if (!colour) throw new Error(`${type}: beads of the family ${family} are not drawn`);
  return colour;
}

/** Elements that are written out in a drawing; carbon is not. */
export const ELEMENT: Record<string, string> = { N: "#2f6fd0", O: "#d2412f", S: "#a88412", P: "#c4681a", F: "#22885a", Cl: "#2c8a4b", Br: "#9a5b2d", I: "#7b48b5" };
/** Every element that has no colour of its own. */
export const OTHER_ELEMENT = "#5b6779";
