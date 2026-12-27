import { describe, expect, it } from "vitest";
import { bestPath, bestPaths, buildLattice, marginals } from "./lattice";
import { library } from "./library";
import { perceive } from "./perceive";
import { allTiles, tileId, type Tile } from "./tiles";

/** Every cover by trying all sets of tiles; for small molecules only. */
function bruteForce(n: number, tiles: Tile[]): number[][] {
  const out: number[][] = [];
  const left = new Array<number>(n).fill(2);
  const go = (chosen: number[]) => {
    const a = left.findIndex((x) => x > 0);
    if (a < 0) {
      out.push([...chosen].sort((x, y) => x - y));
      return;
    }
    tiles.forEach((t, id) => {
      if (!t.atoms.includes(a)) return;
      const take = (x: number) => (t.shared.includes(x) ? 1 : 2);
      if (t.atoms.some((x) => left[x] < take(x))) return;
      if (chosen.includes(id)) return;
      for (const x of t.atoms) left[x] -= take(x);
      go([...chosen, id]);
      for (const x of t.atoms) left[x] += take(x);
    });
  };
  go([]);
  // a half-covered atom can be finished in either order: count each set once
  return [...new Map(out.map((s) => [s.join(","), s])).values()];
}

const pick = (id: string) => library().find((m) => m.id === id)!.chem;

describe("lattice", () => {
  it("holds every cover exactly once: best score, sum and tile probabilities equal brute force", () => {
    for (const id of ["TOLU", "BENZ", "IMID", "ETA", "ACAC", "CYPOL"]) {
      const c = pick(id);
      const tiles = allTiles(c, 4);
      const score = tiles.map((_, i) => Math.sin(i * 12.9898) * 2 - 1);
      const all = bruteForce(c.atoms.length, tiles);
      const value = (s: number[]) => s.reduce((t, i) => t + score[i], 0);
      const l = buildLattice(c, tiles)!;
      const best = bestPath(l, score);
      expect(best.score, id).toBeCloseTo(Math.max(...all.map(value)), 9);
      expect(value(best.tiles)).toBeCloseTo(best.score, 9);
      const z = all.reduce((t, s) => t + Math.exp(value(s)), 0);
      const { logZ, p } = marginals(l, score);
      expect(logZ, id).toBeCloseTo(Math.log(z), 8);
      tiles.forEach((_, i) => expect(p[i]).toBeCloseTo(all.filter((s) => s.includes(i)).reduce((t, s) => t + Math.exp(value(s)), 0) / z, 8));
    }
  });
  it("lists the best covers in order, each once, as brute force ranks them", () => {
    for (const id of ["TOLU", "BENZ", "IMID", "ACAC"]) {
      const c = pick(id);
      const tiles = allTiles(c, 4);
      const score = tiles.map((_, i) => Math.sin(i * 12.9898) * 2 - 1);
      const value = (s: number[]) => s.reduce((t, i) => t + score[i], 0);
      const all = bruteForce(c.atoms.length, tiles).map(value).sort((a, b) => b - a);
      const l = buildLattice(c, tiles)!;
      for (const k of [1, 7, 50]) {
        const paths = bestPaths(l, score, k);
        expect(paths.length, `${id} ${k}`).toBe(Math.min(k, all.length));
        paths.forEach((path, i) => {
          expect(path.score, `${id} ${k} ${i}`).toBeCloseTo(all[i], 9);
          expect(value(path.tiles)).toBeCloseTo(path.score, 9);
        });
        expect(new Set(paths.map((path) => [...path.tiles].sort((a, b) => a - b).join())).size).toBe(paths.length);
      }
      // asked for more than there are, it gives them all
      expect(bestPaths(l, score, all.length + 5).length).toBe(all.length);
    }
    expect(() => bestPaths(buildLattice(pick("ETA"), allTiles(pick("ETA"), 4))!, new Float64Array(99), 0)).toThrow("best 0 covers");
  });
  it("returns null when an atom cannot be covered", () => {
    const c = perceive({ atoms: [{ el: "C", nH: 3 }, { el: "C", nH: 3 }], bonds: [[0, 1]] });
    expect(buildLattice(c, [{ atoms: [0], shared: [] }])).toBeNull();
  });
});

describe("allTiles", () => {
  it("lists each connected group once", () => {
    // connected subgraphs of a chain of 5: 5 + 4 + 3 + 2 + 1
    const c = pick("OCT");
    const tiles = allTiles(c, 8);
    expect(tiles.filter((t) => !t.shared.length).length).toBe(36);
    expect(new Set(tiles.map(tileId)).size).toBe(tiles.length);
    const ring = allTiles(pick("BENZ"), 6);
    expect(ring.filter((t) => !t.shared.length).length).toBe(6 * 5 + 1);
    expect(new Set(ring.map(tileId)).size).toBe(ring.length);
  });
});
