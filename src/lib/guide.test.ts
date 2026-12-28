import { describe, expect, it } from "vitest";
import { barOn, barReach, explainType, FAMILIES, heldMore, ladderMarks, LANES, LEVELS, nameParts, pullOf, signed } from "./guide";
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

describe("the pictures of the guide", () => {
  it("says how much more water holds a level than oil does, in kJ/mol", () => {
    const of = (id: string) => pullOf(LEVELS.find((l) => l.id === id)!);
    expect(of("P6")).toBeCloseTo(4.75 - 2.12, 12);
    expect(of("C1")).toBeCloseTo(2.06 - 3.39, 12);
    expect(of("C1")).toBeLessThan(0);
    // within every family a higher number is held more by water, or as much: that is what the picture of a name says
    for (const family of Object.keys(FAMILIES)) {
      const pulls = LEVELS.filter((l) => l.family === family).map(pullOf);
      for (let i = 1; i < pulls.length; i++) expect(pulls[i], `${family} ${i}`).toBeLessThanOrEqual(pulls[i - 1] + 1e-9);
    }
  });

  it("ends the bars beyond the furthest level of the family, and writes the sign out", () => {
    for (const l of LEVELS) expect(Math.abs(pullOf(l)), l.id).toBeLessThan(barReach(l.family));
    expect([barReach("P"), barReach("C"), barReach("X"), barReach("Q"), barReach("D")]).toEqual([3, 3, 3, 6, 6]);
    expect([signed(2.63), signed(-0.514), signed(0), signed(-3, 0), signed(6, 0)]).toEqual(["+2.63", "\u22120.51", "+0.00", "\u22123", "+6"]);
  });

  it("lays a bar from the middle of its track towards water or towards oil, and says which in words", () => {
    // +1.5 of 3 kJ/mol: from the middle half way to the water end
    expect(barOn(1.5, 3)).toEqual({ from: 50, width: 25, end: 75 });
    // -1.5 of 3 kJ/mol: the same length towards oil
    expect(barOn(-1.5, 3)).toEqual({ from: 25, width: 25, end: 25 });
    expect(barOn(0, 3)).toEqual({ from: 50, width: 0, end: 50 });
    // a bar never leaves its track
    expect(barOn(9, 3)).toEqual({ from: 50, width: 50, end: 100 });
    expect(barOn(-9, 3)).toEqual({ from: 0, width: 50, end: 0 });
    expect(() => barOn(1, 0)).toThrow(/reach above 0 kJ\/mol/);
    expect(() => barOn(Number.NaN, 3)).toThrow(/not NaN/);
    // every level stays inside the track of its family, and the bar is on the side the words name
    for (const l of LEVELS) {
      const { from, width, end } = barOn(pullOf(l), barReach(l.family));
      expect(width, l.id).toBeLessThan(50);
      expect(heldMore(pullOf(l)), l.id).toBe(end > 50 ? "water holds it more" : "oil holds it more");
      expect(from + (end > 50 ? width : 0), l.id).toBeCloseTo(end, 9);
    }
    expect([heldMore(2.63), heldMore(-1.33), heldMore(0.001)]).toEqual(["water holds it more", "oil holds it more", "water and oil hold it alike"]);
  });

  it("takes a name apart piece by piece", () => {
    expect(nameParts("SN4a").map(({ text, role, name }) => [text, role, name])).toEqual([["S", "size", "small"], ["N", "family", "intermediate"], ["4", "level", "level 4 of 6"], ["a", "label", "hydrogen bond acceptor"]]);
    // a regular bead writes no letter for its size, and still has one
    expect(nameParts("C1").map(({ text, name }) => [text, name])).toEqual([["", "regular"], ["C", "apolar"], ["1", "level 1 of 6"]]);
    expect(nameParts("TC5e").map(({ text }) => text).join("")).toBe("TC5e");
    expect(nameParts("SN4ar").map(({ name }) => name).slice(3)).toEqual(["hydrogen bond acceptor", "weaker with its own kind"]);
    // D has no levels, X has four
    expect(nameParts("D").map(({ role }) => role)).toEqual(["size", "family"]);
    expect(nameParts("X2")[2].name).toBe("level 2 of 4");
    expect(nameParts("SQ5n")[0].words).toBe("About 3 heavy atoms; two such beads push each other away from 0.41 nm.");
    // every type of the library reads back as it is written
    for (const m of library()) for (const b of m.beads) expect(nameParts(b.type).map(({ text }) => text).join(""), b.type).toBe(b.type);
    expect(() => nameParts("Z9")).toThrow(/not a Martini 3 bead type/);
  });

  it("puts every level on a line from oil to water, once", () => {
    expect(LANES.flatMap(({ families }) => families).sort()).toEqual(Object.keys(FAMILIES).sort());
    const all = LANES.flatMap(({ families }) => ladderMarks(families));
    expect(all.flatMap(({ ids }) => ids).sort()).toEqual(LEVELS.map((l) => l.id).sort());
    const main = ladderMarks(["P", "N", "C"]);
    expect(main).toHaveLength(18);
    expect([main[0].ids, main[17].ids]).toEqual([["C1"], ["P6"]]);
    for (let i = 1; i < main.length; i++) {
      expect(main[i].pull).toBeGreaterThan(main[i - 1].pull);
      expect(main[i].side).toBe(-main[i - 1].side);
    }
    // X2 and X3 are held alike (2.56 by water, 3.24 by oil): one mark with both names
    expect(ladderMarks(["X"]).map(({ ids }) => ids.join(" "))).toEqual(["X1", "X2 X3", "X4"]);
    expect(ladderMarks(["Q", "D"]).map(({ ids, family }) => `${family}:${ids}`)).toEqual(["Q:Q1", "Q:Q2", "Q:Q3", "Q:Q4", "Q:Q5", "D:D"]);
    // names on one side of the main line are at least 0.2 kJ/mol apart, the width of a name in the picture
    for (const side of [1, -1]) {
      const same = main.filter((m) => m.side === side);
      for (let i = 1; i < same.length; i++) expect(same[i].pull - same[i - 1].pull, same[i].ids[0]).toBeGreaterThan(0.2);
    }
  });
});
