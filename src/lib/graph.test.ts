import { describe, expect, it } from "vitest";
import { bridges, canonicalKey, components, findRings, isomorphism, neighbours, refine, type Bond } from "./graph";

const ring = (n: number, from = 0): Bond[] => Array.from({ length: n }, (_, i) => [from + i, from + ((i + 1) % n)] as Bond);

describe("neighbours and components", () => {
  it("lists neighbours in order and splits pieces", () => {
    const nbr = neighbours(5, [[1, 0], [1, 2], [3, 4]]);
    expect(nbr).toEqual([[1], [0, 2], [1], [4], [3]]);
    expect(components(nbr)).toEqual([[0, 1, 2], [3, 4]]);
    expect(components(nbr, new Set([0, 2, 3]))).toEqual([[0], [2], [3]]);
  });
  it("refuses a bond outside the molecule", () => {
    expect(() => neighbours(2, [[0, 2]])).toThrow(/does not fit 2 atoms/);
    expect(() => neighbours(2, [[1, 1]])).toThrow(/does not fit/);
  });
});

describe("findRings", () => {
  const sizes = (n: number, bonds: Bond[], max?: number) => findRings(neighbours(n, bonds), max).map((r) => r.length).sort();
  it("finds single, fused, bridged and spiro rings", () => {
    expect(sizes(6, ring(6))).toEqual([6]);
    expect(sizes(10, [...ring(10), [0, 5]])).toEqual([6, 6]); // naphthalene: not the ten-ring
    expect(sizes(8, [...ring(8), [0, 4]])).toEqual([5, 5]); // bicyclo[3.3.0]: not the eight-ring
    expect(sizes(7, [...ring(6), [0, 6], [6, 3]])).toEqual([5, 5]); // norbornane
    expect(sizes(5, [...ring(3), [0, 3], [3, 4], [4, 0]])).toEqual([3, 3]);
    expect(sizes(4, [[0, 1], [1, 2], [2, 3]])).toEqual([]);
  });
  it("keeps all six faces of cubane and skips rings above the limit", () => {
    const cube: Bond[] = [...ring(4), ...ring(4, 4), [0, 4], [1, 5], [2, 6], [3, 7]];
    expect(sizes(8, cube)).toEqual([4, 4, 4, 4, 4, 4]);
    expect(sizes(9, ring(9))).toEqual([]);
    expect(sizes(9, ring(9), 9)).toEqual([9]);
  });
  it("returns atoms in ring order", () => {
    const [r] = findRings(neighbours(6, ring(6)));
    r.forEach((a, i) => expect([1, 5]).toContain(Math.abs(a - r[(i + 1) % 6])));
  });
});

describe("canonicalKey", () => {
  const shuffled = (labels: string[], bonds: Bond[], seed: number): [string[], Bond[]] => {
    const p = labels.map((_, i) => i);
    let x = seed;
    for (let i = p.length - 1; i > 0; i--) {
      x = (x * 1103515245 + 12345) % 2147483648;
      const j = x % (i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    const out: string[] = [];
    labels.forEach((l, i) => (out[p[i]] = l));
    return [out, bonds.map(([a, b]) => [p[a], p[b]] as Bond)];
  };
  it("does not depend on the numbering", () => {
    const labels = ["C", "C", "C", "C", "C", "C", "O"];
    const bonds: Bond[] = [...ring(6), [0, 6]];
    const key = canonicalKey(labels, bonds);
    for (let s = 1; s < 40; s++) expect(canonicalKey(...shuffled(labels, bonds, s))).toBe(key);
  });
  it("tells apart graphs that colour refinement cannot: a six-ring and two three-rings", () => {
    const labels = Array<string>(6).fill("C");
    const two: Bond[] = [...ring(3), ...ring(3, 3)];
    expect(new Set(refine(labels, neighbours(6, two))).size).toBe(1);
    expect(canonicalKey(labels, ring(6))).not.toBe(canonicalKey(labels, two));
  });
});

describe("isomorphism", () => {
  it("maps one numbering onto another", () => {
    const a: Bond[] = [[0, 1], [1, 2], [2, 3]];
    const b: Bond[] = [[3, 0], [0, 2], [2, 1]];
    const map = isomorphism(["C", "N", "C", "O"], neighbours(4, a), ["N", "O", "C", "C"], neighbours(4, b))!;
    expect(map).toEqual([3, 0, 2, 1]);
  });
  it("returns null for other bonds, labels or sizes", () => {
    const six = Array<string>(6).fill("C");
    expect(isomorphism(six, neighbours(6, ring(6)), six, neighbours(6, [...ring(3), ...ring(3, 3)]))).toBeNull();
    expect(isomorphism(["C", "O"], neighbours(2, [[0, 1]]), ["C", "N"], neighbours(2, [[0, 1]]))).toBeNull();
    expect(isomorphism(["C"], [[]], [], [])).toBeNull();
  });

  it("finds the bonds that are in no ring", () => {
    // 0-1-2-3-0 ring with a tail 3-4
    const nbr = neighbours(5, [
      [0, 1],
      [1, 2],
      [2, 3],
      [0, 3],
      [3, 4],
    ]);
    expect([...bridges(nbr)].sort()).toEqual(["3-4"]);
    expect([...bridges(neighbours(3, [[0, 1], [1, 2]]))].sort()).toEqual(["0-1", "1-2"]);
    expect([...bridges(neighbours(2, []))]).toEqual([]);
  });
});