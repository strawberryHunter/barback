import { describe, expect, it } from "vitest";
import { beadsAt, load, NAMES } from "../../../validation/backmap/molecules";
import { check, closest, passes, stereocentres, threaded } from "./check";
import type { Copy, Placed } from "./place";
import { shapeOf } from "./shape";
import { sketch } from "./shape.test";

const BOX: [number, number, number] = [10, 10, 10];
const alone = (kind: Copy["kind"], x: Float64Array): [Copy[], Placed] => [[{ kind, beads: beadsAt(kind, x) }], { positions: x, first: Uint32Array.of(0, x.length / 3) }];

describe("stereocentres", () => {
  it.each(NAMES)("%s has as many as RDKit counts", (name) => {
    const { molecule, stereocentres: known } = load(name);
    expect(stereocentres(molecule).length).toBe(known);
  });
});

describe("check", () => {
  it("finds nothing wrong with the given structure", () => {
    const kind = load("cholesterol");
    const report = check(...alone(kind, kind.molecule.positions), BOX);
    expect(report.beads.most).toBeLessThan(1e-9);
    expect(report.bonds).toEqual({ mean: 0, most: 0, count: kind.molecule.bonds.length });
    expect(report.hands).toEqual({ count: 8, wrong: 0 });
    expect(report.doubles.wrong).toBe(0);
    expect(report.threaded).toEqual({ rings: 4, bonds: 0 });
    // Atoms four bonds apart in one molecule are not closer than this, nm
    expect(report.closest!.distance).toBeGreaterThan(0.19);
  });
  it("sees that a mirror image has every hand wrong", () => {
    const kind = load("polyhydroxybutyrate6");
    const mirrored = kind.molecule.positions.map((v, i) => (i % 3 === 0 ? -v : v));
    const report = check(...alone(kind, mirrored), BOX);
    expect(report.hands).toEqual({ count: 6, wrong: 6 });
    expect(report.doubles.wrong).toBe(0);
  });
  it("sees a bead that is off", () => {
    const kind = load("ibuprofen");
    const [copies, placed] = alone(kind, kind.molecule.positions);
    copies[0].beads[0] += 0.3;
    expect(check(copies, placed, BOX).beads.most).toBeCloseTo(0.3);
  });
});

describe("the closest atoms", () => {
  const water = sketch(["O 0 0 0", "H 0.0957 0 0", "H -0.024 0.0927 0"], [[0, 1], [0, 2]]);
  const kind = { molecule: water, shape: shapeOf(water), beads: [] };
  const two = (apart: number): [Copy[], Placed] => [[{ kind, beads: new Float64Array() }, { kind, beads: new Float64Array() }], { positions: Float64Array.from([...water.positions, ...water.positions.map((v, i) => (i % 3 === 0 ? v + apart : v))]), first: Uint32Array.of(0, 3, 6) }];
  it("are found between two molecules, across the edge of the box as well", () => {
    // The hydrogen of the first and the oxygen of the second, nm
    const near = closest(...two(0.25), BOX)!;
    expect(near.distance).toBeCloseTo(0.25 - 0.0957, 9);
    expect(near.atoms).toEqual([1, 3]);
    expect(closest(...two(10.25), BOX)!.distance).toBeCloseTo(0.25 - 0.0957, 9);
  });
  it("are not looked for when nothing is near, or within one small molecule", () => {
    expect(closest(...two(3), BOX)).toBeNull();
  });
});

describe("a bond through a ring", () => {
  const ring = Array.from({ length: 6 }, (_, k) => [0.14 * Math.cos((k * Math.PI) / 3), 0.14 * Math.sin((k * Math.PI) / 3), 0]);
  it("passes through the middle, not beside it", () => {
    expect(passes([0.02, 0.03, -0.07], [0.02, 0.03, 0.07], ring)).toBe(true);
    expect(passes([0.02, 0.03, 0.01], [0.02, 0.03, 0.15], ring)).toBe(false);
    expect(passes([0.3, 0, -0.07], [0.3, 0, 0.07], ring)).toBe(false);
  });
  it("is counted between molecules, across the edge of the box as well", () => {
    const benzene = sketch(ring.map(([x, y, z]) => `C ${x} ${y} ${z}`), [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]]);
    const ethane = sketch(["C 0 0 -0.07", "C 0 0 0.07"], [[0, 1]]);
    const copies: Copy[] = [benzene, ethane].map((molecule) => ({ kind: { molecule, shape: shapeOf(molecule), beads: [] }, beads: new Float64Array() }));
    const at = (far: number): Placed => ({ positions: Float64Array.from([...benzene.positions, ...ethane.positions.map((v, i) => (i % 3 === 0 ? v + far : v))]), first: Uint32Array.of(0, 6, 8) });
    expect(threaded(copies, at(0), BOX)).toEqual({ rings: 1, bonds: 1 });
    expect(threaded(copies, at(10), BOX)).toEqual({ rings: 1, bonds: 1 });
    expect(threaded(copies, at(1), BOX)).toEqual({ rings: 1, bonds: 0 });
  });
});
