import { describe, expect, it } from "vitest";
import { beadsAt, load, NAMES } from "../../../validation/backmap/molecules";
import { breakdown, check, closest, FLAGGED_KEPT, inspect, LIMITS, passes, stereocentres, threaded, type Each } from "./check";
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
  it("are known for every molecule, and two that are too near both need a look", () => {
    const { each } = inspect(...two(0.25), BOX);
    expect([...each.closest].map((v) => +v.toFixed(4))).toEqual([0.1543, 0.1543]);
    // In atoms.gro the water comes after the ion, and one bead of water holds four molecules
    const fine = breakdown([{ name: "SOL", holds: 4, atom: 13, residues: [5, 8] }, { name: "ION", holds: 1, atom: 1, residues: [1, 1] }], each);
    expect(fine.kinds.map(({ name, molecules }) => [name, molecules])).toEqual([["ION", 1], ["SOL", 4]]);
    expect(fine.kinds[1].closest).toBeCloseTo(0.1543, 4);
    expect([fine.flaggedInAll, fine.flagged.length]).toEqual([0, 0]);
    // 0.17 - 0.0957 = 0.0743 nm is under the limit of 0.1 nm
    const near = breakdown([{ name: "SOL", holds: 4, atom: 1, residues: [1, 4] }, { name: "SOL", holds: 4, atom: 13, residues: [5, 8] }], inspect(...two(0.17), BOX).each);
    expect(near.kinds).toHaveLength(1);
    expect([near.kinds[0].molecules, near.kinds[0].flagged, near.flaggedInAll]).toEqual([8, 2, 2]);
    expect(near.flagged.map(({ molecule, number, holds, closest: d }) => [molecule, number, holds, +d!.toFixed(4)])).toEqual([[0, 1, 4, 0.0743], [1, 5, 4, 0.0743]]);
    expect(near.flagged[0].closest!).toBeLessThan(LIMITS.closest);
    // nothing is nearer than 0.4 nm: no number, and no look
    const far = inspect(...two(3), BOX).each;
    expect([...far.closest]).toEqual([Infinity, Infinity]);
    expect(breakdown([{ name: "SOL", holds: 4, atom: 1, residues: [1, 4] }, { name: "SOL", holds: 4, atom: 13, residues: [5, 8] }], far).kinds[0].closest).toBeNull();
    expect(() => breakdown([], each)).toThrow(/0 molecules and the numbers of 2/);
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
    // The ring and the bond through it are two molecules: both have a part in it
    const part = new Uint32Array(2);
    expect(threaded(copies, at(0), BOX, part)).toEqual({ rings: 1, bonds: 1 });
    expect([...part]).toEqual([1, 1]);
    const { each } = inspect(copies, at(0), BOX);
    expect([[...each.ringCount], [...each.threaded]]).toEqual([[1, 0], [1, 1]]);
    const list = breakdown([{ name: "BENZ", holds: 1, atom: 1, residues: [1, 1] }, { name: "ETHA", holds: 1, atom: 7, residues: [2, 2] }], each);
    expect(list.kinds.map(({ name, threaded: t, flagged }) => [name, t.rings, t.molecules, flagged])).toEqual([["BENZ", 1, 1, 1], ["ETHA", 0, 1, 1]]);
    expect(list.flagged.map(({ name, threaded: t }) => [name, t])).toEqual([["BENZ", 1], ["ETHA", 1]]);
    expect([...inspect(copies, at(1), BOX).each.threaded]).toEqual([0, 0]);
  });
});

describe("the checks by molecule", () => {
  const kind = load("ibuprofen");
  const given = kind.molecule.positions;
  const count = given.length / 3;
  const moved = (x: Float64Array, by: number, mirror = false) => x.map((v, i) => (i % 3 === 0 ? (mirror ? -v : v) + by : v));
  // Three molecules 3 nm apart: as given, with its first bead 0.3 nm away from its atoms, and as a mirror image
  const all = [given, moved(given, 3), moved(given, 6, true)];
  const copies: Copy[] = all.map((x) => ({ kind, beads: beadsAt(kind, x) }));
  copies[1].beads[0] += 0.3;
  const placed: Placed = { positions: Float64Array.from(all.flatMap((x) => [...x])), first: Uint32Array.of(0, count, 2 * count, 3 * count) };
  const members = copies.map((_, m) => ({ name: "IBP", holds: 1, atom: 1 + m * count, residues: [m + 1, m + 1] as [number, number] }));
  const beadsOfOne = kind.beads.filter(({ atoms }) => atoms.length > 0).length;

  it("gives every molecule its own numbers, which add up to those of the system", () => {
    const { report, each } = inspect(copies, placed, BOX);
    expect(report).toEqual(check(copies, placed, BOX));
    expect([...each.beadMost].map((v) => +v.toFixed(9))).toEqual([0, 0.3, 0]);
    expect([...each.beadCount]).toEqual([beadsOfOne, beadsOfOne, beadsOfOne]);
    expect([...each.handCount]).toEqual([1, 1, 1]);
    expect([...each.handWrong]).toEqual([0, 0, 1]);
    const sum = (list: ArrayLike<number>) => Array.from(list).reduce((a, b) => a + b, 0);
    expect(Math.sqrt(sum(each.beadSquares) / sum(each.beadCount))).toBeCloseTo(report.beads.mean, 12);
    expect(Math.sqrt(sum(each.bondSquares) / sum(each.bondCount))).toBeCloseTo(report.bonds.mean, 12);
    expect([sum(each.beadCount), sum(each.bondCount), sum(each.handCount), sum(each.handWrong), sum(each.doubleCount), sum(each.ringCount)]).toEqual([report.beads.count, report.bonds.count, report.hands.count, report.hands.wrong, report.doubles.count, report.threaded.rings]);
  });

  it("finds the molecules that need a look although the mean of the system passes, the gravest first", () => {
    const { report, each } = inspect(copies, placed, BOX);
    // 0.3 nm on one bead of eighteen is 0.071 nm as a root mean square: over the limit, the molecule far more so
    const list = breakdown(members, each);
    expect(list.kinds).toHaveLength(1);
    const [row] = list.kinds;
    expect([row.name, row.molecules, row.beads.count, row.hands.count, row.hands.wrong, row.flagged]).toEqual(["IBP", 3, 3 * beadsOfOne, 3, 1, 2]);
    expect(row.beads.mean).toBeCloseTo(report.beads.mean, 12);
    expect(row.beads.most).toBeCloseTo(0.3, 9);
    expect(row.bonds).toEqual(report.bonds);
    expect(list.flaggedInAll).toBe(2);
    // The mirror image is another molecule and comes first; then the one whose bead is off
    expect(list.flagged.map(({ molecule, number, atom, residues }) => [molecule, number, atom, residues])).toEqual([[2, 3, 1 + 2 * count, [3, 3]], [1, 2, 1 + count, [2, 2]]]);
    expect([list.flagged[0].hands, list.flagged[0].beads]).toEqual([1, undefined]);
    expect(list.flagged[1].beads).toBeCloseTo(0.3 / Math.sqrt(beadsOfOne), 9);
    expect(list.flagged[1].beads!).toBeGreaterThan(LIMITS.beadOff);
    expect(list.flagged[1].hands).toBeUndefined();
  });

  it("keeps no more than fifty molecules to look at, and says how many there are", () => {
    const many = 3 * FLAGGED_KEPT;
    const each: Each = { beadSquares: new Float64Array(many), beadMost: new Float64Array(many), beadCount: new Uint32Array(many).fill(1), bondSquares: new Float64Array(many), bondMost: new Float64Array(many), bondCount: new Uint32Array(many), handCount: new Uint32Array(many).fill(1), handWrong: new Uint32Array(many).fill(1), doubleCount: new Uint32Array(many), doubleWrong: new Uint32Array(many), ringCount: new Uint32Array(many), threaded: new Uint32Array(many), closest: new Float64Array(many).fill(Infinity) };
    const list = breakdown(Array.from({ length: many }, (_, m) => ({ name: "X", holds: 1, atom: 1 + m, residues: [m + 1, m + 1] as [number, number] })), each);
    expect([list.flagged.length, list.flaggedInAll, list.kinds[0].flagged]).toEqual([FLAGGED_KEPT, many, many]);
    // Equally bad: in the order of atoms.gro
    expect(list.flagged.slice(0, 3).map(({ number }) => number)).toEqual([1, 2, 3]);
  });
});
