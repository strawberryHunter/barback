import { describe, expect, it } from "vitest";
import { load } from "../../../validation/backmap/molecules";
import { distance, findRings, neighbours, shapeOf, side, volume, type Molecule } from "./shape";

/** nm; a molecule written as "C 0 0 0" lines */
export function sketch(lines: string[], bonds: [number, number][], name = "test"): Molecule {
  const atoms = lines.map((line, i) => ({ element: line.split(" ")[0], name: `${line.split(" ")[0]}${i + 1}`, residue: "TST", residueNumber: 1 }));
  return { name, atoms, bonds, positions: Float64Array.from(lines.flatMap((line) => line.split(" ").slice(1).map(Number))) };
}

describe("neighbours and rings", () => {
  it("lists the partners of every atom", () => expect(neighbours(3, [[0, 1], [1, 2]])).toEqual([[1], [0, 2], [1]]));
  it("refuses a bond to an atom that does not exist", () => expect(() => neighbours(2, [[0, 2]])).toThrow("Bond 1-3 does not fit a molecule of 2 atoms."));
  it("finds both rings of a bicycle once", () => {
    const bonds: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [4, 6], [6, 7], [7, 8], [8, 9], [9, 5]];
    const rings = findRings(neighbours(10, bonds));
    expect(rings.map((ring) => ring.length)).toEqual([6, 6]);
    for (const ring of rings) ring.forEach((a, k) => expect(bonds.some(([i, j]) => [a, ring[(k + 1) % 6]].sort().join() === [i, j].sort().join())).toBe(true));
  });
  it("finds the four rings of cholesterol", () => expect(load("cholesterol").shape.rings.map((ring) => ring.length).sort()).toEqual([5, 6, 6, 6]));
});

describe("geometry", () => {
  const x = Float64Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  it("measures distances", () => expect(distance(x, 1, 2)).toBeCloseTo(Math.SQRT2));
  it("gives mirror images opposite volumes", () => {
    expect(volume(x, 0, 1, 2, 3)).toBeCloseTo(1);
    expect(volume(x, 0, 2, 1, 3)).toBeCloseTo(-1);
  });
  it("tells cis from trans", () => {
    expect(side(Float64Array.from([0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0]), 0, 1, 2, 3)).toBeCloseTo(1);
    expect(side(Float64Array.from([0, 1, 0, 0, 0, 0, 1, 0, 0, 1, -1, 0]), 0, 1, 2, 3)).toBeCloseTo(-1);
  });
});

describe("shapeOf", () => {
  it("keeps the double bond of oleate cis", () => {
    const { molecule, shape } = load("oleate");
    const isCarbon = (a: number) => molecule.atoms[a].element === "C";
    const chain = Array.from({ length: shape.cis.length }, (_, k) => k).filter((k) => [0, 1, 2, 3].every((n) => isCarbon(shape.stiff[4 * k + n])));
    expect(chain.map((k) => shape.cis[k])).toEqual([1]);
  });
  it("gives every atom with three or more neighbours a hand unless it is flat", () => {
    const { molecule, shape } = load("ibuprofen");
    const centres = Array.from({ length: shape.volumes.length }, (_, k) => shape.centres[4 * k]);
    const next = neighbours(molecule.atoms.length, molecule.bonds);
    // ring and acid carbons are flat
    expect(centres.sort((a, b) => a - b)).toEqual(next.flatMap((around, i) => (around.length === 4 ? [i] : [])));
    expect(shape.volumes.every((v) => Math.abs(v) > 1e-4)).toBe(true);
  });
  it("lists bonds first and leaves close atoms out of the repulsion", () => {
    const { molecule, shape } = load("polystyrene8");
    molecule.bonds.forEach(([i, j], k) => {
      expect([shape.pairs[2 * k], shape.pairs[2 * k + 1]]).toEqual([i, j]);
      expect(shape.near[i]).toContain(j);
    });
  });
  it("refuses positions that do not match the atoms", () => expect(() => shapeOf({ ...sketch(["C 0 0 0", "C 0.15 0 0"], [[0, 1]]), positions: new Float64Array(3) })).toThrow("test: 2 atoms, but 1 positions."));

  it("knows how to turn every kind of centre over", () => {
    const { molecule, shape } = load("cholesterol");
    const flips = new Map(shape.flips.map((flip, k) => [shape.centres[4 * k], flip]));
    const next = neighbours(molecule.atoms.length, molecule.bonds);
    const hydrogens = (a: number) => next[a].filter((k) => molecule.atoms[k].element === "H").length;
    for (const [centre, flip] of flips) {
      if (hydrogens(centre) >= 2) expect(flip).toHaveProperty("swap");
      // the smallest branch goes along: one hydrogen, or a whole methyl group
      else expect((flip as { mirror: number[] }).mirror.length).toBe(hydrogens(centre) === 1 ? 2 : 5);
    }
  });
});
