import { describe, expect, it } from "vitest";
import { axisOf, stripOf } from "./Bonded";

describe("stripOf", () => {
  it("puts the band, the range and the model on the axis in percent", () => {
    const s = stripOf({ mean: 0.4, sd: 0.05, min: 0.3, max: 0.5, model: 0.45 }, 0, 1);
    expect(s.left).toBeCloseTo(35, 9);
    expect(s.width).toBeCloseTo(10, 9);
    expect([s.from, s.to, s.model].map((v) => Math.round(v))).toEqual([30, 50, 45]);
  });

  it("keeps a band that can be seen where nothing moves, and stays inside the axis", () => {
    const s = stripOf({ mean: 0.27, sd: 0, min: 0.27, max: 0.27, model: 2 }, 0, 1);
    expect(s.width).toBe(0.6);
    expect(s.model).toBe(100);
  });

  it("fails on an axis without length", () => {
    expect(() => stripOf({ mean: 1, sd: 0, min: 1, max: 1, model: 1 }, 1, 1)).toThrow(/no length/);
  });
});

describe("axisOf", () => {
  it("runs from a little under the shortest length to a little over the longest, in tenths of a nm", () => {
    expect(axisOf([{ kind: "bond", min: 0.41, max: 0.52, model: 0.47 }, { kind: "constraint", min: 0.26, max: 0.27, model: 0.61 }])).toEqual({ low: 0.2, high: 0.7 });
    expect(axisOf([{ kind: "bond", min: 0.02, max: 0.1, model: 0.05 }]).low).toBe(0);
  });

  it("runs from 0 to 180 degrees for angles", () => {
    expect(axisOf([{ kind: "angle", min: 100, max: 150, model: 120 }])).toEqual({ low: 0, high: 180 });
  });
});
