import { describe, expect, it } from "vitest";
import { previewLine } from "./Preview";
import { beadDelay } from "./Structure";

describe("previewLine", () => {
  it("names the molecule with its heavy atoms and its beads", () => {
    expect(previewLine("Ibuprofen", { chem: { atoms: new Array(15) }, beads: new Array(6) })).toBe("Ibuprofen: 15 heavy atoms in 6 beads");
  });

  it("says one atom and one bead in the singular", () => {
    expect(previewLine("Water", { chem: { atoms: [0] }, beads: [0] })).toBe("Water: 1 heavy atom in 1 bead");
  });
});

describe("beadDelay", () => {
  it("lets every bead come in later than the one before, the first one after the atoms are seen", () => {
    expect(beadDelay(0)).toBeGreaterThan(0);
    expect(beadDelay(3) - beadDelay(2)).toBe(beadDelay(1) - beadDelay(0));
    expect(beadDelay(1)).toBeGreaterThan(beadDelay(0));
  });
});
