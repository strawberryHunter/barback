import { describe, expect, it } from "vitest";
import { arrive, lineAfter, lineAt, previewLine, typeLine } from "./Hero";
import { density, nameWidth, plateFor, plateOf } from "./Plate";
import { EXAMPLES } from "../lib/menu";
import { beadDelay } from "./Structure";

describe("previewLine", () => {
  it("counts the heavy atoms of the molecule and its beads", () => {
    expect(previewLine({ chem: { atoms: new Array(15) }, beads: new Array(6) })).toBe("15 heavy atoms in 6 beads");
  });

  it("says one atom and one bead in the singular", () => {
    expect(previewLine({ chem: { atoms: [0] }, beads: [0] })).toBe("1 heavy atom in 1 bead");
  });
});

describe("beadDelay", () => {
  it("lets every bead come in later than the one before, the first one after the atoms are seen", () => {
    expect(beadDelay(0)).toBeGreaterThan(0);
    expect(beadDelay(3) - beadDelay(2)).toBe(beadDelay(1) - beadDelay(0));
    expect(beadDelay(1)).toBeGreaterThan(beadDelay(0));
  });
});

describe("typeLine", () => {
  it("says the size, the kind and the polarity of a bead type", () => {
    const line = typeLine("TC5");
    expect(line).toMatch(/^TC5: tiny bead of about \d/);
    expect(line).not.toMatch(/\.$/);
  });

  it("fails on what is not a bead type of a molecule", () => {
    expect(() => typeLine("XX9")).toThrow();
  });
});

describe("the line between beads and atoms", () => {
  it("comes in from the right edge once, always moving left, and rests where it should", () => {
    const way = Array.from({ length: 21 }, (_, k) => arrive(k / 20));
    expect([way[0], way[20], arrive(3)]).toEqual([96, 52, 52]);
    for (let k = 1; k < way.length; k++) expect(way[k]).toBeLessThan(way[k - 1]);
  });

  it("follows the arrow keys, goes to its ends and leaves other keys alone", () => {
    expect([lineAfter("ArrowRight", 50), lineAfter("ArrowLeft", 50), lineAfter("ArrowRight", 50, true)]).toEqual([52, 48, 60]);
    expect([lineAfter("Home", 50), lineAfter("End", 50), lineAfter("ArrowRight", 95)]).toEqual([4, 96, 96]);
    expect(lineAfter("Tab", 50)).toBeNull();
  });

  it("stands under the pointer and never leaves the picture", () => {
    expect(lineAt(350, 100, 500)).toBe(50);
    expect([lineAt(0, 100, 500), lineAt(900, 100, 500)]).toEqual([4, 96]);
  });
});

describe("plateOf", () => {
  it("has a painted figure for every example, with a type for every bead", () => {
    for (const { file, atoms, beads } of EXAMPLES) {
      const plate = plateOf(file);
      expect([plate.atoms.length, plate.beads.length, plate.types.length]).toEqual([atoms, beads, beads]);
    }
    expect(() => plateOf("water.pdb")).toThrow(/no painted figure/);
  });
});

describe("density", () => {
  it("paints two pixels for one, and fewer for a picture that would be too large", () => {
    expect(density(390, 460)).toBe(2);
    expect(density(2560, 900) ** 2 * 2560 * 900).toBeCloseTo(6e6, -1);
  });
});

describe("plateFor", () => {
  const at = (x: number): [number, number, number] => [x, 0, 0];
  const molecule = { chem: { atoms: [{ el: "C" }, { el: "O" }] }, xyz: [at(0), at(1.4)], beads: [{ type: "TP1" }], positions: [at(0.7)] } as unknown as Parameters<typeof plateFor>[0];

  it("paints a molecule of the reader, and gives nothing where the file holds no places", () => {
    const plate = plateFor(molecule);
    expect([plate?.atoms.length, plate?.beads.length, plate?.types]).toEqual([2, 1, ["TP1"]]);
    expect(plateFor({ ...molecule, xyz: [], positions: [] })).toBeNull();
    expect(plateFor({ ...molecule, beads: [], positions: [] })).toBeNull();
  });
});

describe("nameWidth", () => {
  it("grows with the name", () => expect(nameWidth("SN4ar") - nameWidth("SN4a")).toBeCloseTo(10.6));
});
