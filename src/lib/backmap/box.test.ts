import { describe, expect, it } from "vitest";
import { boxCorners, boxDiagonal, cryst1ToBox, fractional, lattice, minImage } from "./box";

describe("box", () => {
  it("matches direct rectangular wrapping", () => {
    const lat = lattice([4, 5, 6]);
    expect(lat.isRectangular).toBe(true);
    expect(lat.volume).toBeCloseTo(120, 12);
    expect(lat.heights).toEqual([4, 5, 6]);
    const [dx, dy, dz] = minImage(4.2, -5.3, 3.1, lat);
    expect(dx).toBeCloseTo(0.2, 12);
    expect(dy).toBeCloseTo(-0.3, 12);
    expect(dz).toBeCloseTo(-2.9, 12);
    const [fx, fy, fz] = fractional(-0.4, 5.5, 12.6, lat);
    expect(fx).toBeCloseTo(0.9, 12);
    expect(fy).toBeCloseTo(0.1, 12);
    expect(fz).toBeCloseTo(0.1, 12);
  });

  it("computes exact MIC in a rhombic dodecahedron across skewed faces and Voronoi boundary", () => {
    const d = 4;
    const dodec = [d, d, d * Math.SQRT1_2, 0, 0, 0, 0, d / 2, d / 2] as const;
    const lat = lattice(dodec);
    expect(lat.isRectangular).toBe(false);
    // Volume of rhombic dodecahedron is d^3 / sqrt(2)
    expect(lat.volume).toBeCloseTo(d ** 3 / Math.SQRT2, 9);

    // Shift a small vector (0.15, -0.1, 0.2) by lattice vector c = (2, 2, 2.828427...)
    const cShift = [0.15 + lat.c[0], -0.1 + lat.c[1], 0.2 + lat.c[2]];
    const [mx, my, mz] = minImage(cShift[0], cShift[1], cShift[2], lat);
    expect(Math.hypot(mx - 0.15, my + 0.1, mz - 0.2)).toBeLessThan(1e-10);

    // Test a vector near the Voronoi boundary where plain fractional rounding can pick a farther corner
    const p = [0.1, 0.1, 0.05];
    const [rx, ry, rz] = minImage(p[0] + lat.a[0] + lat.b[0] - lat.c[0], p[1] + lat.a[1] + lat.b[1] - lat.c[1], p[2] + lat.a[2] + lat.b[2] - lat.c[2], lat);
    expect(Math.hypot(rx - p[0], ry - p[1], rz - p[2])).toBeLessThan(1e-10);
  });

  it("converts hexagonal CRYST1 angles and computes exact perpendicular heights", () => {
    const hex = cryst1ToBox(4, 4, 6, 90, 90, 120);
    expect(hex).toHaveLength(9);
    const lat = lattice(hex);
    const expectedH = 4 * Math.sin((120 * Math.PI) / 180);
    expect(lat.heights[0]).toBeCloseTo(expectedH, 9);
    expect(lat.heights[1]).toBeCloseTo(expectedH, 9);
    expect(lat.heights[2]).toBeCloseTo(6, 9);
    expect(lat.volume).toBeCloseTo(4 * expectedH * 6, 9);

    // Displace by vector b = (-2, 3.4641, 0) plus tiny offset (0.12, -0.08, 0.05)
    const [dx, dy, dz] = minImage(0.12 + lat.b[0], -0.08 + lat.b[1], 0.05 + lat.b[2], lat);
    expect(Math.hypot(dx - 0.12, dy + 0.08, dz - 0.05)).toBeLessThan(1e-10);
  });

  it("returns rectangular 3-tuple when CRYST1 angles are 90 degrees", () => {
    expect(cryst1ToBox(3, 4, 5, 90, 90, 90)).toEqual([3, 4, 5]);
  });

  it("computes parallelepiped corners and longest diagonal", () => {
    const corners = boxCorners([3, 4, 5]);
    expect(corners).toHaveLength(8);
    expect(corners[0]).toEqual([0, 0, 0]);
    expect(corners[7]).toEqual([3, 4, 5]);
    expect(boxDiagonal([3, 4, 5])).toBeCloseTo(Math.hypot(3, 4, 5), 12);

    const hex = cryst1ToBox(4, 4, 6, 90, 90, 120);
    expect(boxDiagonal(hex)).toBeGreaterThan(6);
  });

  it("rejects zero-volume or invalid triclinic boxes", () => {
    expect(() => lattice([0, 4, 5])).toThrow(/zero volume/i);
    expect(() => lattice([4, 4, 0, 0, 0, 0, 0, 1, 1])).toThrow(/zero volume/i);
    expect(() => cryst1ToBox(4, 4, 6, 90, 90, 180)).toThrow(/invalid triclinic/i);
  });
});
