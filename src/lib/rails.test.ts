import { describe, expect, it } from "vitest";
import { rails, spread, type Spot } from "./rails";

describe("spread", () => {
  it("leaves labels alone that do not touch, and parts two in the same place evenly", () => {
    expect(spread([{ x: 50, wide: 20 }, { x: 150, wide: 20 }], 0, 200, 10)).toEqual([50, 150]);
    const [a, b] = spread([{ x: 100, wide: 20 }, { x: 100, wide: 20 }], 0, 200, 10);
    expect([a, b]).toEqual([85, 115]);
  });

  it("keeps a row on the stage, and closes it up when it is too long", () => {
    const xs = spread(Array.from({ length: 4 }, () => ({ x: 195, wide: 40 })), 0, 200, 10);
    expect(xs[0] - 20).toBeGreaterThanOrEqual(-1e-6);
    expect(xs[3] + 20).toBeLessThanOrEqual(200 + 1e-6);
    for (let i = 1; i < 4; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(50 - 1e-6);
    const tight = spread(Array.from({ length: 5 }, () => ({ x: 100, wide: 42 })), 0, 200, 10);
    expect(tight[0] - 21).toBeCloseTo(0);
    expect(tight[4] + 21).toBeCloseTo(200);
  });
});

describe("rails", () => {
  const spots: Spot[] = Array.from({ length: 13 }, (_, i) => ({ x: 120 + (i * 37) % 300, y: 200 + 40 * Math.sin(i), r: 30, wide: 46 }));
  const made = rails(spots, 640, 420);

  it("names every bead once, half of them above, and no label touches another", () => {
    expect(made).toHaveLength(13);
    expect(Math.abs(made.filter((l) => l.isAbove).length - 6.5)).toBeLessThan(1);
    for (const side of [true, false]) {
      const row = made.filter((l) => l.isAbove === side).sort((a, b) => a.x - b.x);
      for (let i = 1; i < row.length; i++) expect(row[i].x - row[i - 1].x).toBeGreaterThanOrEqual(46);
    }
  });

  it("puts both rows off the molecule and on the stage", () => {
    for (const l of made) {
      expect(l.y).toBeGreaterThanOrEqual(0);
      expect(l.y).toBeLessThanOrEqual(420);
      for (const s of spots) expect(Math.abs(l.y - s.y)).toBeGreaterThan(s.r);
    }
    expect(rails([], 640, 420)).toEqual([]);
  });
});
