import { describe, expect, it } from "vitest";
import plates from "../data/plates.json";
import { atomRadius, axes, beadPaint, beadRadius, cast, figures, paint, PAINT, seen, steady, water, type Sphere, type Vec } from "./plate";

const ball = (x: number, z: number, r: number, over: Partial<Sphere> = {}): Sphere => ({ x, y: 0, z, r, fill: "#ff0000", line: "#000000", figure: true, ...over });
const pixel = (picture: Uint8ClampedArray, at: number) => [...picture.slice(4 * at, 4 * at + 4)];

describe("radii and colours", () => {
  it("draws beads at half of sigma (0.34, 0.41 and 0.47 nm) and atoms at their van der Waals radius, in Å", () => {
    expect([beadRadius("TC5"), beadRadius("SN2a"), beadRadius("P4")]).toEqual([1.7, 2.05, 2.35]);
    expect([atomRadius("C"), atomRadius("O"), atomRadius("Zn")]).toEqual([1.7, 1.52, 1.8]);
  });

  it("paints a bead by its family, and fails on a family it has no colour for", () => {
    expect(beadPaint("SP1d")).toBe(PAINT.family.P);
    expect(() => beadPaint("W")).toThrow();
  });
});

describe("steady", () => {
  it("gives the same numbers between 0 and 1 for the same seed", () => {
    const [a, b] = [steady(3), steady(3)];
    const row = Array.from({ length: 50 }, a);
    expect(row).toEqual(Array.from({ length: 50 }, b));
    expect(Math.min(...row)).toBeGreaterThan(0);
    expect(Math.max(...row)).toBeLessThan(1);
  });
});

describe("axes", () => {
  it("finds the long axis of a box of points, and turns without a mirror", () => {
    const points = [-3, 3].flatMap((a) => [-2, 2].flatMap((b) => [-1, 1].map((c): Vec => [c + 5, a, b])));
    const { middle, rows } = axes(points);
    expect(middle.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([5, 0, 0]);
    expect(Math.abs(rows[0][1])).toBeCloseTo(1);
    expect(Math.abs(rows[1][2])).toBeCloseTo(1);
    const [x, y, z] = rows;
    expect(x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])).toBeCloseTo(1);
  });

  it("fails without points", () => expect(() => axes([])).toThrow(/no points/));
});

describe("figures", () => {
  const { atoms, beads } = plates["ATP.pdb"];
  const molecule = { atoms: atoms.map(([el]) => ({ el: String(el) })), xyz: atoms.map((a) => a.slice(1) as unknown as Vec), beads: beads.map(([type]) => ({ type: String(type) })), positions: beads.map((b) => b.slice(1) as unknown as Vec) };

  it("lays ATP along the page, keeps its distances and holds every sphere inside the frame", () => {
    const f = figures(molecule);
    expect([f.atoms.length, f.beads.length]).toEqual([31, 13]);
    expect(f.width).toBeGreaterThan(f.height);
    const gap = (a: Sphere, b: Sphere) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    expect(gap(f.atoms[0], f.atoms[30])).toBeCloseTo(Math.hypot(...[0, 1, 2].map((k) => molecule.xyz[0][k] - molecule.xyz[30][k])), 6);
    for (const s of [...f.atoms, ...f.beads]) {
      expect(Math.abs(s.x) + s.r).toBeLessThanOrEqual(f.width / 2 + 1e-9);
      expect(Math.abs(s.y) + s.r).toBeLessThanOrEqual(f.height / 2 + 1e-9);
    }
  });

  it("turns about the long axis: the width stays, the height does not, and the distances are kept", () => {
    const [flat, rolled] = [figures(molecule), figures(molecule, -75)];
    expect(rolled.width).toBeCloseTo(flat.width, 6);
    expect(rolled.height).toBeLessThan(flat.height);
    const gap = (f: typeof flat) => Math.hypot(f.beads[0].x - f.beads[9].x, f.beads[0].y - f.beads[9].y, f.beads[0].z - f.beads[9].z);
    expect(gap(rolled)).toBeCloseTo(gap(flat), 6);
  });

  it("fails when a bead has no place", () => expect(() => figures({ ...molecule, positions: [] })).toThrow(/0 for 13 beads/));
});

describe("water", () => {
  it("stands four molecules of three atoms where the other picture has one bead", () => {
    const [beads, atoms] = [water(40, 30, "beads"), water(40, 30, "atoms")];
    expect(atoms).toHaveLength(beads.length * 12);
    beads.forEach((b, k) => {
      const oxygens = [0, 3, 6, 9].map((n) => atoms[12 * k + n]);
      expect(oxygens.reduce((t, o) => t + o.x, 0) / 4).toBeCloseTo(b.x, 6);
      expect(oxygens.reduce((t, o) => t + o.y, 0) / 4).toBeCloseTo(b.y, 6);
    });
    expect([...beads, ...atoms].every((s) => !s.figure)).toBe(true);
  });
});

describe("cast, paint and seen", () => {
  const spheres = [ball(-2, 0, 3), ball(2, 4, 3, { fill: "#00ff00" })];
  const picture = cast(spheres, 120, 80, 10);

  it("shows the nearer sphere where two cover each other, and nothing beside them", () => {
    expect(picture.owner[40 * 120 + 60]).toBe(1);
    expect(picture.owner[40 * 120 + 20]).toBe(0);
    expect(picture.owner[0]).toBe(-1);
  });

  it("is light towards the upper left and darker in a crescent below", () => {
    expect(picture.light[22 * 120 + 30]).toBe(1);
    expect(picture.light[62 * 120 + 90]).toBe(0);
  });

  it("fills a sphere with its colour, draws the ink where the shape changes and leaves the paper clear", () => {
    const out = paint(picture, spheres, 3);
    expect(pixel(out, 40 * 120 + 75)).toEqual([0, 255, 0, 255]);
    expect(pixel(out, 0)).toEqual([0, 0, 0, 0]);
    const edge = picture.owner.slice(40 * 120, 41 * 120).indexOf(1);
    expect(pixel(out, 40 * 120 + edge)).toEqual([0, 0, 0, 255]);
    expect(pixel(paint(picture, spheres, 3, PAINT.ground), 0)).toEqual([0x17, 0x53, 0x5c, 255]);
  });

  it("finds the widest place for a name on what is seen of each sphere", () => {
    const [left, right] = seen(picture, 2, 12);
    expect(right.x).toBeCloseTo(80, -0.5);
    expect(Math.abs(right.y - 40)).toBeLessThan(3);
    expect(right.wide).toBeGreaterThan(54);
    expect(right.wide).toBeLessThan(61);
    // the left one is covered from x = 50 on
    expect(left.x + left.wide / 2).toBeLessThan(56);
    expect(left.wide).toBeGreaterThan(20);
    expect(seen(cast([ball(0, 0, 1), ball(0, 9, 5)], 60, 60, 4), 2, 4)[0].wide).toBe(0);
  });
});
