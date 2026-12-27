import { describe, expect, it } from "vitest";
import { closest, fit, project, springLayout } from "./layout";
import { perceive } from "./perceive";

describe("layout", () => {
  it("flattens a flat molecule without losing its shape", () => {
    // a square in the y-z plane
    const xyz = [
      [0, 0, 0],
      [0, 2, 0],
      [0, 2, 2],
      [0, 0, 2],
    ];
    const p = project(xyz);
    const side = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
    const diagonal = Math.hypot(p[0][0] - p[2][0], p[0][1] - p[2][1]);
    expect(side).toBeCloseTo(2, 6);
    expect(diagonal).toBeCloseTo(2 * Math.SQRT2, 6);
  });

  it("keeps a straight molecule at its length", () => {
    for (const d of [[1, 1, 1], [1, 0, 0], [0, 0, 1], [0.2, -3, 1]]) {
      const p = project([0, 1, 2.5].map((t) => d.map((x) => t * x)));
      expect(Math.hypot(p[0][0] - p[2][0], p[0][1] - p[2][1])).toBeCloseTo(2.5 * Math.hypot(...d), 6);
      expect(p.every((q) => Math.abs(q[1]) < 1e-6)).toBe(true);
    }
  });

  it("draws a ring from its bonds alone, with every bond about the same length", () => {
    const chem = perceive({
      atoms: Array.from({ length: 6 }, () => ({ el: "C", nH: 1 })),
      bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 5]],
    });
    const p = springLayout(chem);
    const lengths = chem.bonds.map(([i, j]) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]));
    const mean = lengths.reduce((t, x) => t + x, 0) / lengths.length;
    expect(mean).toBeGreaterThan(1);
    for (const l of lengths) expect(Math.abs(l - mean) / mean).toBeLessThan(0.25);
    // the same molecule always comes out the same way
    expect(springLayout(chem)).toEqual(p);
  });

  it("fits points into a box", () => {
    const p = fit(
      [
        [0, 0],
        [1, 1],
      ],
      100,
      100,
      10,
    );
    expect(p[0][0]).toBeCloseTo(10, 6);
    expect(p[0][1]).toBeCloseTo(90, 6);
    expect(p[1][1]).toBeCloseTo(10, 6);
    expect(closest(p)).toBeCloseTo(Math.hypot(80, 80), 6);
    expect(fit([], 10, 10)).toEqual([]);
    expect(project([])).toEqual([]);
    expect(closest([[0, 0]])).toBe(1);
  });
});
