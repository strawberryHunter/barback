import { describe, expect, it } from "vitest";
import { atomRadius, beadRadius, sasa, spherePoints } from "./sasa";

describe("sasa", () => {
  it("gives a lone atom the area of its sphere", () => {
    const r = 0.175;
    const probe = 0.191;
    const { total } = sasa([[0, 0, 0]], [r], probe, 4000);
    expect(total).toBeCloseTo(4 * Math.PI * (r + probe) ** 2, 6);
  });

  it("leaves an atom buried inside a bigger one with no area", () => {
    const { perAtom, total } = sasa(
      [
        [0, 0, 0],
        [0, 0, 0],
      ],
      [0.3, 0.1],
      0.1,
      2000,
    );
    expect(perAtom[1]).toBe(0);
    expect(total).toBeCloseTo(4 * Math.PI * 0.16, 6);
  });

  it("takes the right part off two spheres that overlap", () => {
    // the cap each sphere loses has the area 2 pi R h with h = R - d/2
    const R = 0.3;
    const d = 0.4;
    const { total } = sasa(
      [
        [0, 0, 0],
        [d, 0, 0],
      ],
      [R, R],
      0,
      8000,
    );
    const whole = 2 * 4 * Math.PI * R * R;
    const lost = 2 * (2 * Math.PI * R * (R - d / 2));
    expect(total / (whole - lost)).toBeCloseTo(1, 2);
  });

  it("spreads the points evenly and says when it cannot", () => {
    const p = spherePoints(500);
    expect(p).toHaveLength(500);
    for (const q of p) expect(Math.hypot(...q)).toBeCloseTo(1, 6);
    const mean = [0, 1, 2].map((c) => p.reduce((t, q) => t + q[c], 0) / p.length);
    for (const m of mean) expect(Math.abs(m)).toBeLessThan(0.01);
    expect(() => spherePoints(0)).toThrow(/at least one point/);
  });

  it("knows the radii and says when it does not", () => {
    expect(atomRadius("C")).toBe(0.175);
    expect(beadRadius("TC5")).toBe(0.191);
    expect(beadRadius("SN4a")).toBe(0.23);
    expect(beadRadius("P2")).toBe(0.264);
    expect(() => atomRadius("Xx")).toThrow(/no van der Waals radius/);
    expect(() => sasa([[0, 0, 0]], [], 0.1)).toThrow(/1 positions but 0 radii/);
  });
});
