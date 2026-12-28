import { describe, expect, it } from "vitest";
import type { Scene } from "./backmap/job";
import { atomRadius, beadRadius, blend, bondsAmong, boxFits, ease, elementColour, moleculeColour, moleculesOf, shown, span, turned, waterColour } from "./scene3d";

/** Three molecules of two beads and a bead of water; every bead has two atoms once they are placed. */
function scene(placed: boolean): Scene {
  const beads = 7;
  const positions = Float32Array.from({ length: 3 * beads }, (_, i) => (i % 3 === 0 ? Math.floor(i / 3) : 0));
  return {
    box: [8, 8, 8],
    beads: { positions, heavy: Uint8Array.from([4, 3, 4, 2, 4, 4, 4]), element: Uint8Array.from([6, 8, 6, 7, 6, 6, 8]), molecule: Int32Array.from([0, 0, 1, 1, 2, 2, 3]), water: Uint8Array.from([0, 0, 0, 0, 0, 0, 1]), bonds: Uint32Array.from([0, 1, 2, 3, 4, 5]) },
    atoms: placed ? { positions: Float32Array.from({ length: 3 * 2 * beads }, (_, i) => i / 10), element: new Uint8Array(2 * beads).fill(6), bead: Uint32Array.from({ length: 2 * beads }, (_, a) => Math.floor(a / 2)), bonds: Uint32Array.from([0, 1, 2, 3, 12, 13]) } : null,
  };
}

describe("the picture of beads and atoms", () => {
  it("draws a bead as large as its size in Martini 3, in nm", () => {
    expect([beadRadius(5), beadRadius(4), beadRadius(3), beadRadius(2), beadRadius(1), beadRadius(0)]).toEqual([0.235, 0.235, 0.205, 0.17, 0.17, 0.235]);
    expect(atomRadius(1)).toBeLessThan(atomRadius(6));
  });

  it("turns without stretching, and leaves the scene alone when it is not turned", () => {
    // adding 0 makes a minus zero a plain zero, which is all the difference there is
    expect(turned(0, 0).map((v) => v + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const m = turned(0.7, -0.4);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(m[3 * i] * m[3 * j] + m[3 * i + 1] * m[3 * j + 1] + m[3 * i + 2] * m[3 * j + 2]).toBeCloseTo(i === j ? 1 : 0, 12);
    // a quarter turn about the upright axis brings what was on the right to the back
    const q = turned(Math.PI / 2, 0);
    expect([q[0], q[3], q[6]].map((v) => Math.round(v))).toEqual([0, 0, -1]);
  });

  it("eases from 0 to 1 and stays there", () => {
    expect([ease(-1), ease(0), ease(0.5), ease(1), ease(2)]).toEqual([0, 0, 0.5, 1, 1]);
  });

  it("leaves water out unless it is asked for", () => {
    const dry = shown(scene(true), { water: false, only: null, budget: 1000 });
    expect([...dry.beads]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(dry.atoms.length).toBe(12);
    expect(dry.every).toBe(1);
    const wet = shown(scene(true), { water: true, only: null, budget: 1000 });
    expect([wet.beads.length, wet.atoms.length]).toEqual([7, 14]);
  });

  it("shows one molecule alone, with its atoms", () => {
    const one = shown(scene(true), { water: false, only: 1, budget: 1 });
    expect([...one.beads]).toEqual([2, 3]);
    expect([...one.atoms]).toEqual([4, 5, 6, 7]);
    expect(one.every).toBe(1);
  });

  it("draws one molecule in so many when there are more points than there is room for", () => {
    const thin = shown(scene(true), { water: false, only: null, budget: 9 });
    // 6 beads and 12 atoms are 18 points: every second molecule
    expect(thin.every).toBe(2);
    expect([...thin.beads]).toEqual([0, 1, 4, 5]);
    expect([...thin.atoms]).toEqual([0, 1, 2, 3, 8, 9, 10, 11]);
    expect(() => shown(scene(false), { water: true, only: null, budget: 0 })).toThrow(/at least one point/);
  });

  it("lists the molecules that are not water", () => {
    expect(moleculesOf(scene(false))).toEqual([0, 1, 2]);
  });

  it("finds the middle and the reach of what is shown", () => {
    const { middle, reach } = span(scene(false).beads.positions, Uint32Array.from([0, 1, 2, 3, 4]));
    expect(middle).toEqual([2, 0, 0]);
    expect(reach).toBe(2);
    expect(span(new Float32Array(0), new Uint32Array(0))).toEqual({ middle: [0, 0, 0], reach: 1 });
    expect(() => span(Float32Array.from([NaN, 0, 0]), Uint32Array.from([0]))).toThrow(/no position/);
  });

  it("keeps the bonds whose two ends are shown", () => {
    expect([...bondsAmong(Uint32Array.from([0, 1, 2, 3, 4, 5]), Uint32Array.from([0, 1, 2]), 7)]).toEqual([0, 1]);
  });

  it("tells neighbouring molecules apart by colour", () => {
    expect(moleculeColour(0, false)).not.toBe(moleculeColour(1, false));
    expect(moleculeColour(0, false)).toBe(moleculeColour(10, false));
    expect(moleculeColour(3, false)).not.toBe(moleculeColour(3, true));
    expect(moleculeColour(-1, false)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("draws the box only when what is shown fills a fair part of it", () => {
    // one molecule of 0.9 nm reach in a box of 5.8 nm: the edges would run off the picture
    expect(boxFits([5.8, 5.8, 5.8], 0.9)).toBe(false);
    // twelve molecules spread over a box of 3.46 nm, and a melt that fills its box
    expect(boxFits([3.458, 3.458, 3.458], 2.6)).toBe(true);
    expect(boxFits([4, 4, 4], 4)).toBe(true);
  });

  it("blends two colours", () => {
    expect([blend("#000000", "#ffffff", 0.5), blend("#102030", "#ffffff", 0), blend("#102030", "#ff0000", 2)]).toEqual(["#808080", "#102030", "#ff0000"]);
    expect(() => blend("red", "#ffffff", 0.5)).toThrow(/#rrggbb/);
  });

  it("gives every element a colour for a light and a dark page", () => {
    expect(elementColour(8, false)).not.toBe(elementColour(8, true));
    expect(elementColour(99, false)).toBe("#8a8f86");
    expect(waterColour(true)).not.toBe(elementColour(8, true));
  });
});
