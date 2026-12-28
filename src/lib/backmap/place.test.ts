import { describe, expect, it } from "vitest";
import { beadsAt, load, NAMES } from "../../../validation/backmap/molecules";
import { check } from "./check";
import { compare } from "../../../validation/backmap/truth";
import { about, anyRotation, bestRotation, dice, joined, place, rightHands, shapeAlone, strainOf, type Copy } from "./place";
import { shapeOf } from "./shape";
import { sketch } from "./shape.test";

const BOX: [number, number, number] = [6, 6, 6];
type Rotation = ReturnType<typeof anyRotation>;
const determinant = ([a, b, c]: Rotation) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const turned = (r: Rotation, v: number[]) => r.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]) as [number, number, number];

describe("random numbers and rotations", () => {
  it("are the same for the same seed", () => {
    const [a, b, c] = [dice(5), dice(5), dice(6)];
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(c()).not.toBe(first[0]);
    expect(first.every((v) => v >= 0 && v < 1)).toBe(true);
  });
  it("rotate and do not mirror", () => {
    const random = dice(1);
    for (let k = 0; k < 20; k++) {
      const r = anyRotation(random);
      expect(determinant(r)).toBeCloseTo(1);
      expect(Math.hypot(...turned(r, [1, 2, 3]))).toBeCloseTo(Math.sqrt(14));
    }
  });
  it("turns about an axis", () => expect(turned(about([0, 0, 1], Math.PI / 2), [1, 0, 0]).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 1, 0]));
  it("finds the rotation between two pictures of the same points", () => {
    const random = dice(3);
    const points: [number, number, number][] = [[1, 0, 0], [0, 2, 0], [0, 0, 3]];
    const wanted = anyRotation(random);
    const found = bestRotation(points, points.map((p) => turned(wanted, p)), anyRotation(random));
    found.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(wanted[i][j], 4)));
  });
});

describe("one molecule", () => {
  it("finds its shape on its beads", () => {
    const kind = load("cholesterol");
    const copy: Copy = { kind, beads: beadsAt(kind, kind.answers[0]) };
    const { positions, strain, tries } = shapeAlone(copy, dice(1));
    expect(strain.wrong).toBe(0);
    // nm; its rings have other bends in the given structure, and the beads still pull at them
    expect(strain.distance).toBeLessThan(0.05);
    expect(strainOf(positions, 0, copy)).toEqual(strain);
    expect(tries).toBeLessThan(12);
  });
  it("gets a wrong hand turned right", () => {
    // nm; a carbon with four different atoms on it
    const molecule = sketch(["C 0 0 0", "H 0.063 0.063 0.063", "F -0.078 -0.078 0.078", "Cl -0.102 0.102 -0.102", "Br 0.112 -0.112 -0.112"], [[0, 1], [0, 2], [0, 3], [0, 4]]);
    const shape = shapeOf(molecule);
    const x = Float64Array.from(molecule.positions);
    expect(rightHands(x, 0, shape)).toBe(0);
    // Fluorine and chlorine change places
    for (let axis = 0; axis < 3; axis++) [x[6 + axis], x[9 + axis]] = [x[9 + axis], x[6 + axis]];
    const lengths = () => [1, 2, 3, 4].map((a) => Math.hypot(x[3 * a] - x[0], x[3 * a + 1] - x[1], x[3 * a + 2] - x[2]));
    const before = lengths();
    expect(rightHands(x, 0, shape)).toBe(1);
    expect(rightHands(x, 0, shape)).toBe(0);
    // Turning it over has changed no distance to the carbon
    lengths().forEach((length, k) => expect(length).toBeCloseTo(before[k], 9));
  });
  it("has neighbouring beads where atoms are bonded or shared", () => {
    const next = joined(load("polypropylene24"));
    expect(next.map((around) => around.length)).toEqual([1, ...new Array<number>(22).fill(2), 1]);
  });
  it("is not held back by a bead without atoms, a virtual site", () => {
    const kind = load("ibuprofen");
    const withSite = { ...kind, beads: [...kind.beads, { name: "V", atoms: [], shares: [] }] };
    const wanted = Float64Array.from([...beadsAt(kind, kind.answers[0]), 9, 9, 9]);
    const { strain } = shapeAlone({ kind: withSite, beads: wanted }, dice(1));
    // nm; the site lies far away and counts for nothing
    expect(strain.beads).toBeLessThan(0.03);
    expect(check([{ kind: withSite, beads: wanted }], place([{ kind: withSite, beads: wanted }], BOX), BOX).beads.count).toBe(kind.beads.length);
  });
  it("says which atom has no bead", () => {
    const kind = load("ibuprofen");
    const beads = kind.beads.map((bead) => ({ ...bead, atoms: bead.atoms.filter((a) => a !== 14), shares: bead.shares.filter((_, k) => bead.atoms[k] !== 14) }));
    expect(() => shapeAlone({ kind: { ...kind, beads }, beads: beadsAt(kind, kind.answers[0]) }, dice(1))).toThrow("ibuprofen: atom O15 belongs to no bead.");
  });
});

describe("back from the beads", () => {
  // nm; a tenth more than what validation/truth.ts gives for these shapes
  const OFF: Record<string, number> = { cholesterol: 0.08, ibuprofen: 0.1, oleate: 0.125, peptide: 0.11, polyhydroxybutyrate6: 0.105, polypropylene24: 0.125, polystyrene8: 0.025, sucrose: 0.11 };
  it.each(NAMES)("%s has its atoms where they were and every hand right", (name) => {
    const { off, bond, hands, doubles, threaded, shapes } = compare(name);
    expect(hands).toEqual({ count: load(name).stereocentres * shapes, wrong: 0 });
    expect(doubles.wrong).toBe(0);
    expect(threaded).toBe(0);
    expect(off.mean).toBeLessThan(OFF[name]);
    expect(bond).toBeLessThan(0.02);
  });
});

describe("many molecules", () => {
  const kind = load("ibuprofen");
  // Close together: 16 molecules in a layer with 0.75 nm between them, two of them across the edge
  const copies: Copy[] = Array.from({ length: 16 }, (_, k) => {
    const middle = [0, 1, 2].map((axis) => kind.molecule.positions.filter((_, i) => i % 3 === axis).reduce((sum, v) => sum + v, 0) / kind.molecule.atoms.length);
    const at = [0.75 * (k % 4), 0.75 * Math.floor(k / 4), 0];
    return { kind, beads: beadsAt(kind, kind.molecule.positions.map((v, i) => v - middle[i % 3] + at[i % 3])) };
  });
  const placed = place(copies, BOX);
  it("lie one after the other in the list", () => {
    expect([...placed.first]).toEqual(Array.from({ length: 17 }, (_, m) => 33 * m));
    expect(placed.positions.length).toBe(3 * 33 * 16);
    expect(placed.positions.every(Number.isFinite)).toBe(true);
  });
  it("do not overlap", () => {
    const x = placed.positions;
    let closest = Infinity;
    for (let i = 0; i < 33 * 16; i++) for (let j = i + 1; j < 33 * 16; j++) {
      if (Math.floor(i / 33) === Math.floor(j / 33)) continue;
      const d = [0, 1, 2].map((axis) => x[3 * i + axis] - x[3 * j + axis]).map((v, axis) => v - BOX[axis] * Math.round(v / BOX[axis]));
      closest = Math.min(closest, Math.hypot(...d));
    }
    // nm; a hydrogen bond is 0.165
    expect(closest).toBeGreaterThan(0.13);
  });
  it("come out the same again, and say how far they are", () => {
    const said: number[] = [];
    expect(place(copies, BOX, { progress: (done) => said.push(done) }).positions).toEqual(placed.positions);
    expect(said[0]).toBe(0);
    expect(said.every((done, k) => done >= (said[k - 1] ?? 0) && done < 1)).toBe(true);
    expect(said.length).toBeGreaterThan(100);
  });
  it("needs a size for every element", () => {
    const odd = { ...kind, molecule: { ...kind.molecule, atoms: kind.molecule.atoms.map((atom, i) => (i === 0 ? { ...atom, element: "Xx" } : atom)) } };
    expect(() => place([{ kind: odd, beads: copies[0].beads }], BOX)).toThrow("no radius for Xx");
  });
});
