import { describe, expect, it } from "vitest";
import { LADDER, summary, type Row } from "./benchmark";

/**
 * Two made-up molecules whose every number can be worked out by hand, so that the table of the paper
 * is checked against an answer that does not come from the same code.
 */
function rows(): Row[] {
  const type = (published: string, given: string, votes: string, network: string) => ({ published, given, part: 0.5, similarity: 0.5, votes, network });
  return [
    {
      id: "A",
      heavy: 6,
      beads: 2,
      made: 2,
      sameMapping: true,
      foundBeads: 2,
      bonds: 3,
      bondsRight: 3,
      types: [type("P4", "P4", "P4", "P4"), type("C1", "C2", "C2", "C1")],
      probability: [],
      bothRight: 1,
    },
    {
      id: "B",
      heavy: 4,
      beads: 2,
      made: 3,
      sameMapping: false,
      foundBeads: 1,
      bonds: 2,
      bondsRight: 1,
      types: [type("SN4a", "SN4a", "SN4a", "SN4a"), type("Q5", "P2", "Q5", "P2")],
      probability: [],
      bothRight: 1,
    },
  ];
}

describe("summary", () => {
  it("counts a handmade case the way it was counted by hand", () => {
    const s = summary(rows());
    expect(s.molecules).toBe(2);
    expect(s.beads).toBe(4);
    expect(s["same mapping, % of molecules"]).toBe(50); // 1 of 2
    expect(s["published beads found, %"]).toBe(75); // (2 + 1) of 4 published
    expect(s["predicted beads that are published ones, %"]).toBe(60); // (2 + 1) of (2 + 3) made
    expect(s["bonds kept or cut as published, %"]).toBe(80); // (3 + 1) of (3 + 2)
    expect(s["same type for the published atoms, %"]).toBe(50); // P4 and SN4a
    expect(s["the same, by the votes alone, %"]).toBe(75); // everything but C1
    expect(s["the same, by the network alone, %"]).toBe(75); // everything but Q5
    expect(s["votes and network agree, % of beads"]).toBe(50); // P4 and SN4a
    expect(s["same type where they agree, %"]).toBe(100); // both of those are right
    expect(s["same type where they do not, %"]).toBe(0); // neither of the other two is
    expect(s["same family and level, %"]).toBe(50); // P4 and N4; C1 is given C2 and Q5 is given P2
    expect(s["same size, %"]).toBe(100); // R, R, S, R on both sides
    expect(s["P, N, C types at most one level apart, %"]).toBe(100); // Q5 is not on the ladder and is left out
    expect(s["P, N, C types, mean distance in levels"]).toBe(0.33); // 0, 1, 0 over three beads
    expect(s["atoms and type both right, % of beads"]).toBe(50); // 1 + 1 of 4
  });

  it("says nothing rather than zero when there is nothing to count", () => {
    const s = summary([]);
    expect(s.molecules).toBe(0);
    expect(s.beads).toBe(0);
    expect(s["published beads found, %"]).toBeNaN();
  });

  it("has every P, N and C type of Martini 3 on the ladder, once, from water-loving to oil-loving", () => {
    expect(LADDER).toHaveLength(18);
    expect(new Set(LADDER).size).toBe(18);
    for (const family of ["P", "N", "C"]) for (let level = 1; level <= 6; level++) expect(LADDER).toContain(`${family}${level}`);
    expect(LADDER[0]).toBe("P6");
    expect(LADDER[LADDER.length - 1]).toBe("C1");
  });
});
