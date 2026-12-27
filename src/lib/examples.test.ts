import { describe, expect, it } from "vitest";
import { countTypes, examplesOf } from "./examples";
import { explainType } from "./guide";
import { keyOf, library } from "./library";
import { typedBeads } from "./typing";

const typed = typedBeads(library());

describe("examplesOf", () => {
  it("gives the published groups of a type, the most common first, in the smallest molecule that shows them", () => {
    const molecules = library();
    const list = examplesOf("TC5e", typed, molecules);
    expect(list.length).toBeGreaterThan(0);
    expect(list.map((e) => e.molecules)).toEqual(list.map((e) => e.molecules).sort((a, b) => b - a));
    for (const e of list) {
      const m = molecules.find((x) => keyOf(x) === e.key)!;
      expect(m.beads.some((b) => b.type === "TC5e" && b.atoms.join() === e.atoms.join()), e.id).toBe(true);
    }
  });

  it("takes a level as well, over all its sizes and labels", () => {
    const list = examplesOf("N4", typed, library());
    expect(new Set(list.map((e) => explainType(e.type).level.id))).toEqual(new Set(["N4"]));
    expect(new Set(list.map((e) => e.type)).size).toBeGreaterThan(1);
    expect(examplesOf("P6", typed, library())).toEqual([]);
  });
});

describe("countTypes", () => {
  it("counts every published bead once", () => {
    const counts = countTypes(typed);
    expect(Object.values(counts).reduce((t, n) => t + n, 0)).toBe(typed.length);
    expect(counts.TC5).toBeGreaterThan(10);
  });
});
