import { describe, expect, it } from "vitest";
import { glow, mulberry, shelf, silhouette } from "./backdrop";

describe("mulberry", () => {
  it("gives the same numbers for the same seed, all in [0, 1)", () => {
    const a = mulberry(7);
    const b = mulberry(7);
    const numbers = Array.from({ length: 200 }, () => a());
    expect(numbers).toEqual(Array.from({ length: 200 }, () => b()));
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThan(1);
    expect(new Set(numbers).size).toBeGreaterThan(190);
  });
});

describe("shelf", () => {
  const random = mulberry(20261229);
  const rows = Array.from({ length: 60 }, () => shelf(random, 2560, 150));

  it("fills the shelf from its left end to past its right end", () => {
    for (const row of rows) {
      expect(row[0].x - row[0].width / 2).toBeLessThanOrEqual(0);
      const last = row[row.length - 1];
      expect(last.x + last.width / 2).toBeGreaterThan(2560 - 150 * 1.5);
    }
  });

  it("lets nothing stand in something else", () => {
    for (const row of rows)
      for (let i = 1; i < row.length; i++) expect(row[i].x - row[i].width / 2).toBeGreaterThan(row[i - 1].x + row[i - 1].width / 2 + 150 * 0.06);
  });

  it("puts mostly bottles on it, with martini glasses and tumblers between them", () => {
    const all = rows.flat();
    const share = (kind: string) => all.filter((v) => v.kind === kind).length / all.length;
    expect(share("bottle")).toBeGreaterThan(0.55);
    expect(share("martini")).toBeGreaterThan(0.12);
    expect(share("tumbler")).toBeGreaterThan(0.08);
    for (const v of all.filter((b) => b.kind === "bottle")) {
      expect(v.height).toBeGreaterThanOrEqual(150 * 0.8);
      expect(v.height).toBeLessThan(150 * 1.18);
    }
  });

  it("draws the same shelf for the same seed and refuses one without a length", () => {
    expect(shelf(mulberry(3), 900, 120)).toEqual(shelf(mulberry(3), 900, 120));
    expect(() => shelf(mulberry(3), 0, 120)).toThrow(/0 px/);
  });
});

describe("silhouette", () => {
  for (const kind of ["bottle", "martini", "tumbler"] as const)
    it(`stands a ${kind} on its foot, as wide and as tall as asked, the same on both sides`, () => {
      const corners = silhouette({ kind, width: 40, height: 100 });
      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      expect(Math.min(...ys)).toBe(0);
      expect(Math.max(...ys)).toBe(100);
      expect(Math.max(...xs)).toBe(20);
      expect(Math.min(...xs)).toBe(-20);
      for (const [x, y] of corners) expect(corners.some(([mx, my]) => Math.abs(mx + x) < 1e-9 && Math.abs(my - y) < 1e-9)).toBe(true);
    });

  it("gives a bottle a neck narrower than its body and a martini glass a stem", () => {
    const top = (kind: "bottle" | "martini") => silhouette({ kind, width: 40, height: 100 }).filter((c) => c[1] === 100).map((c) => Math.abs(c[0]));
    expect(Math.max(...top("bottle"))).toBeCloseTo(6, 12);
    expect(Math.max(...top("martini"))).toBe(20);
    const stem = silhouette({ kind: "martini", width: 40, height: 100 }).filter((c) => c[1] > 5 && c[1] < 55);
    expect(Math.max(...stem.map((c) => Math.abs(c[0])))).toBeCloseTo(1.2, 12);
  });
});

describe("glow", () => {
  it("goes from dimmest to brightest and back once in a period", () => {
    expect(glow(0, 8)).toBe(0);
    expect(glow(4, 8)).toBe(1);
    expect(glow(8, 8)).toBeCloseTo(0, 12);
    expect(glow(2, 8)).toBeCloseTo(0.5, 12);
    for (let t = 0; t <= 16; t += 0.37) {
      expect(glow(t, 8)).toBeGreaterThanOrEqual(0);
      expect(glow(t, 8)).toBeLessThanOrEqual(1);
    }
  });

  it("starts a light that is ahead further into its period, and refuses a period of nothing", () => {
    expect(glow(1, 8, 3)).toBe(glow(4, 8));
    expect(() => glow(1, 0)).toThrow(/0 s/);
  });
});
