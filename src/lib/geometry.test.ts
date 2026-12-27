import { describe, expect, it } from "vitest";
import { beadBonds, beadPositions, beadWeights, distance, massOf, radiusOfGyration } from "./geometry";

describe("bead geometry", () => {
  it("weights an own atom twice and a shared one once, and drops the hydrogens of a shared atom", () => {
    const hydrogens = [[0, 1], [2], []];
    expect([...beadWeights({ atoms: [0, 1], shared: [1] }, hydrogens)]).toEqual([
      [0, 2],
      [-1, 2],
      [-2, 2],
      [1, 1],
    ]);
    // the weights of an atom add up to two over all beads, as in the published .ndx files
    const beads = [{ atoms: [0, 1], shared: [1] }, { atoms: [1, 2], shared: [1] }];
    const total = new Map<number, number>();
    for (const b of beads) for (const [a, w] of beadWeights(b, hydrogens)) total.set(a, (total.get(a) ?? 0) + w);
    expect(total.get(1)).toBe(2);
  });

  it("puts a bead at the weighted centre of its atoms", () => {
    const heavy = [
      [0, 0, 0],
      [2, 0, 0],
    ];
    const p = beadPositions([{ atoms: [0, 1], shared: [] }], heavy, [[], []], []);
    expect(p[0]).toEqual([1, 0, 0]);
    // a hydrogen pulls the centre towards itself
    const q = beadPositions([{ atoms: [0], shared: [] }], heavy, [[0]], [[1, 0, 0]]);
    expect(q[0]).toEqual([0.5, 0, 0]);
  });

  it("puts a bead without atoms at the mean of the beads it marks", () => {
    const heavy = [
      [0, 0, 0],
      [3, 0, 0],
      [0, 3, 0],
    ];
    const beads = [
      { atoms: [0], shared: [] },
      { atoms: [1], shared: [] },
      { atoms: [2], shared: [] },
      { atoms: [], shared: [], centreOf: [0, 1, 2] },
    ];
    const p = beadPositions(beads, heavy, [[], [], []], []);
    expect(p[3]).toEqual([1, 1, 0]);
  });

  it("says which atom has no position instead of giving NaN", () => {
    expect(() => beadPositions([{ atoms: [0, 5], shared: [] }], [[0, 0, 0]], [[], []], [])).toThrow(/no position for atom 5/);
  });

  it("measures the radius of gyration of two equal masses as half their distance", () => {
    expect(radiusOfGyration([[0, 0, 0], [2, 0, 0]], [1, 1])).toBeCloseTo(1, 12);
    expect(() => radiusOfGyration([[0, 0, 0]], [0])).toThrow(/sum to zero/);
    expect(distance([0, 0, 0], [3, 4, 0])).toBe(5);
    expect(massOf("C")).toBe(12.011);
    expect(() => massOf("Xx")).toThrow(/no mass/);
  });

  it("bonds beads that share an atom or hold bonded atoms", () => {
    const beads = [
      { atoms: [0, 1], shared: [1] },
      { atoms: [1, 2], shared: [1] },
      { atoms: [3], shared: [] },
    ];
    expect(beadBonds(beads, [[0, 1], [1, 2], [2, 3]])).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });
});
