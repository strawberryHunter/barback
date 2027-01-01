import { describe, expect, it } from "vitest";
import { commonTiles, pairTiles, sameMapping } from "./compare";
import { library } from "./library";
import type { Tile } from "./tiles";

const pick = (id: string) => library().find((m) => m.id === id)!.chem;

/** Tiles from atom numbers, with the atoms that appear twice marked as shared. */
function tiles(...groups: number[][]): Tile[] {
  const seen = new Map<number, number>();
  for (const g of groups) for (const a of g) seen.set(a, (seen.get(a) ?? 0) + 1);
  return groups.map((g) => ({ atoms: [...g].sort((x, y) => x - y), shared: g.filter((a) => (seen.get(a) ?? 0) > 1).sort((x, y) => x - y) }));
}

describe("sameMapping", () => {
  // benzene is a ring of six carbons, 0-1-2-3-4-5-0
  it("calls two cuts of benzene the same when a rotation carries one onto the other", () => {
    const c = pick("BENZ");
    expect(c.atoms.length).toBe(6);
    expect(sameMapping(c, tiles([0, 1], [2, 3], [4, 5]), tiles([1, 2], [3, 4], [5, 0]))).toBe(true);
  });

  // toluene: 0 is the methyl carbon, 1 the ring carbon it hangs on, then 2..6 around the ring
  it("calls the two mirror images of a toluene mapping the same", () => {
    const c = pick("TOLU");
    expect(c.atoms.length).toBe(7);
    expect(sameMapping(c, tiles([0, 1, 2], [3, 4], [5, 6]), tiles([0, 1, 6], [5, 4], [3, 2]))).toBe(true);
  });

  it("tells two real alternatives apart", () => {
    const c = pick("TOLU");
    expect(sameMapping(c, tiles([0, 1, 2], [3, 4], [5, 6]), tiles([0, 1], [2, 3], [4, 5, 6]))).toBe(false);
  });

  it("says no when the two do not even have the same number of beads", () => {
    const c = pick("BENZ");
    expect(sameMapping(c, tiles([0, 1], [2, 3], [4, 5]), tiles([0, 1, 2], [3, 4, 5]))).toBe(false);
  });

  it("sees the shared atoms, not only the groups", () => {
    const c = pick("BENZ");
    // the same six atoms in three beads, but one pair shares an atom with its neighbours
    expect(sameMapping(c, tiles([0, 1], [2, 3], [4, 5]), tiles([0, 1, 2], [2, 3, 4], [4, 5, 0]))).toBe(false);
  });
});

describe("commonTiles", () => {
  it("counts every bead when a mapping is compared with itself", () => {
    const c = pick("TOLU");
    const a = tiles([0, 1, 2], [3, 4], [5, 6]);
    expect(commonTiles(c, a, a)).toBe(3);
  });

  it("counts a bead and its mirror image as the same bead", () => {
    const c = pick("TOLU");
    expect(commonTiles(c, tiles([0, 1, 2], [3, 4], [5, 6]), tiles([0, 1, 6], [5, 4], [3, 2]))).toBe(3);
  });

  it("counts only the beads that have a partner", () => {
    const c = pick("TOLU");
    // the first two beads are in both; the third is cut into two single atoms on the right
    expect(commonTiles(c, tiles([0, 1, 2], [3, 4], [5, 6]), tiles([0, 1, 2], [3, 4], [5], [6]))).toBe(2);
  });

  it("counts a repeated bead once for each copy and no more", () => {
    const c = pick("BENZ");
    // all three pairs of benzene are the same bead by symmetry, so two on the right match two of the three
    expect(commonTiles(c, tiles([0, 1], [2, 3], [4, 5]), tiles([0, 1], [2, 3]))).toBe(2);
  });

  it("counts the beads two different mappings happen to share and no others", () => {
    const c = pick("TOLU");
    // only [5,6] is in both: the mirror plane through the methyl carries it onto [2,3]
    expect(commonTiles(c, tiles([0, 1, 2], [3, 4], [5, 6]), tiles([0, 1], [2, 3], [4, 5, 6]))).toBe(1);
  });

  it("finds nothing in common when no bead of one is a bead of the other", () => {
    const c = pick("TOLU");
    expect(commonTiles(c, tiles([0, 1, 2]), tiles([3, 4], [4, 5, 6]))).toBe(0);
  });
});

describe("pairTiles", () => {
  // benzene: the three beads of a cut are equal by symmetry
  it("takes no bead twice, and of equal ones the preferred first", () => {
    const c = pick("BENZ");
    const a = tiles([0, 1], [2, 3], [4, 5]);
    expect(pairTiles(c, a, a.slice(0, 1))).toEqual([0, -1, -1]);
    expect(pairTiles(c, a, a.slice(0, 2), (i, j) => i === 2 && j === 1)).toEqual([0, -1, 1]);
    expect(pairTiles(c, a, a, (i, j) => j === 2 - i)).toEqual([2, 1, 0]);
  });

  it("finds as many partners as there are common tiles", () => {
    const c = pick("TOLU");
    const a = tiles([0, 1, 2], [3, 4], [5, 6]);
    const b = tiles([0, 1, 6], [5, 4], [3], [2]);
    expect(pairTiles(c, a, b).filter((j) => j >= 0)).toHaveLength(commonTiles(c, a, b));
  });
});
