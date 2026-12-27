import { describe, expect, it } from "vitest";
import { explainType, FAMILIES, LEVELS } from "./guide";
import { library } from "./library";
import { beadTypes } from "./typing";

describe("explainType", () => {
  it("takes a type apart", () => {
    const { size, family, level, labels } = explainType("SN4ar");
    expect([size.letter, size.mass, family.letter, level.id]).toEqual(["S", 54, "N", "N4"]);
    expect(labels.map((l) => l.name)).toEqual(["hydrogen bond acceptor", "weaker with its own kind"]);
    expect(explainType("D").level.id).toBe("D");
    expect(explainType("Q5n").labels[0].name).toBe("negative ion");
  });

  it("has words for every type a bead of a molecule can have", () => {
    for (const size of ["R", "S", "T"]) for (const type of beadTypes(size)) expect(explainType(type).size.letter, type).toBe(size);
    for (const m of library()) for (const b of m.beads) expect(explainType(b.type).type).toBe(b.type);
  });

  it("refuses what is not a type", () => {
    for (const wrong of ["W", "Z9", "C7", ""]) expect(() => explainType(wrong), wrong).toThrow();
  });
});

describe("LEVELS", () => {
  it("runs from water to oil within the polar, intermediate and apolar families", () => {
    const pull = LEVELS.filter((l) => "PNC".includes(l.family)).map((l) => l.water - l.oil);
    expect(pull).toHaveLength(18);
    // C2 is held by oil a little less than C1, compared with water: equal within the rounding of the table
    for (let i = 1; i < pull.length; i++) expect(pull[i], LEVELS[i].id).toBeLessThanOrEqual(pull[i - 1] + 0.12);
    expect(new Set(LEVELS.map((l) => l.family)).size).toBe(Object.keys(FAMILIES).length);
  });
});
