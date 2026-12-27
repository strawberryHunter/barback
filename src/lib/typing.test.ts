import { describe, expect, it } from "vitest";
import { library } from "./library";
import { publishedTiles } from "./mapping";
import { beadProfile, beadTypes, similarities, similarity, splitType, typedBeads, TYPING } from "./typing";

const beads = typedBeads(library());

describe("similarities", () => {
  it("gives exactly what comparing one bead at a time gives", () => {
    const some = library().filter((_, i) => i % 29 === 0);
    expect(some.length).toBeGreaterThan(8);
    for (const m of some)
      for (const tile of publishedTiles(m)) {
        const query = beadProfile(m.chem, tile);
        const all = similarities(query, beads);
        beads.forEach((b, i) => {
          if (i % 7 === 0) expect(all[i], `${m.id} ${i}`).toBe(similarity(query, b.profile, TYPING));
        });
      }
  });
  it("is 1 for a bead and itself", () => {
    beads.forEach((b, i) => {
      if (i % 97 === 0) expect(similarities(b.profile, beads)[i]).toBeCloseTo(1, 12);
    });
  });
});

describe("beadTypes", () => {
  it("lists the 280 types the force field has in each size, and every type a published model uses", () => {
    const all = new Set(["R", "S", "T"].flatMap(beadTypes));
    expect(["R", "S", "T"].map((s) => beadTypes(s).length)).toEqual([280, 280, 280]);
    expect(all.size).toBe(840);
    for (const type of all) expect(() => splitType(type)).not.toThrow();
    for (const m of library()) for (const b of m.beads) expect(all.has(b.type), `${m.id} ${b.type}`).toBe(true);
    for (const type of ["P7", "C1d", "N3v", "X5", "Q6", "SQ5a", "Dp", "W"]) expect(all.has(type), type).toBe(false);
    expect(() => beadTypes("M")).toThrow("R, S or T");
  });
});
