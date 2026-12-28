import { describe, expect, it } from "vitest";
import { builtIn, NAMINGS, waters } from "./builtin";
import { check } from "./check";
import type { Structure } from "./gro";
import { place } from "./place";
import { distance } from "./shape";
import { assemble, findMolecules } from "./system";

describe("waters", () => {
  const four = waters(4, NAMINGS.gromacs.water);
  it("have the shape of TIP3P", () => {
    for (let k = 0; k < 4; k++) {
      const [o, h1, h2] = [3 * k, 3 * k + 1, 3 * k + 2];
      expect(distance(four.positions, o, h1)).toBeCloseTo(0.09572, 6);
      expect(distance(four.positions, o, h2)).toBeCloseTo(0.09572, 6);
      // 104.52 degrees between the two bonds
      expect(distance(four.positions, h1, h2)).toBeCloseTo(2 * 0.09572 * Math.sin((104.52 * Math.PI) / 360), 6);
    }
  });
  it.each([2, 3, 4])("%i of them are 0.28 nm apart, around the middle", (count) => {
    const { positions, atoms } = waters(count, NAMINGS.gromacs.water);
    expect(atoms.length).toBe(3 * count);
    for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) expect(distance(positions, 3 * a, 3 * b)).toBeCloseTo(0.28, 6);
    for (let axis = 0; axis < 3; axis++) expect(Array.from({ length: count }, (_, k) => positions[9 * k + axis]).reduce((sum, v) => sum + v, 0)).toBeCloseTo(0, 9);
  });
  it("are residues of their own, with the names of the force field", () => {
    expect(four.atoms.slice(0, 4)).toEqual([
      { name: "OW", element: "O", residue: "SOL", residueNumber: 1 },
      { name: "HW1", element: "H", residue: "SOL", residueNumber: 1 },
      { name: "HW2", element: "H", residue: "SOL", residueNumber: 1 },
      { name: "OW", element: "O", residue: "SOL", residueNumber: 2 },
    ]);
    expect(waters(1, NAMINGS["charmm-gui"].water).atoms.map(({ name, residue }) => `${residue} ${name}`)).toEqual(["TIP3 OH2", "TIP3 H1", "TIP3 H2"]);
  });
  it("come as one to four", () => expect(() => waters(5, NAMINGS.gromacs.water)).toThrow("A bead of 5 water molecules is not known; 1 to 4 are."));
});

describe("builtIn", () => {
  it("knows the water beads and how many molecules each is", () => {
    const water = builtIn("gromacs").filter(({ topology }) => topology.name === "SOL");
    expect(water.map(({ beads, topology }) => [beads[0].name, topology.count])).toEqual([["W", 4], ["SW", 3], ["TW", 2]]);
    expect(water[0].beads[0].shares).toEqual([0.25, 0, 0, 0.25, 0, 0, 0.25, 0, 0, 0.25, 0, 0]);
  });
  it("calls the ions as the force field does", () => {
    const sodium = (naming: Parameters<typeof builtIn>[0]) => builtIn(naming).find(({ beads }) => beads[0].name === "NA")!;
    expect(sodium("gromacs").molecule.atoms).toEqual([{ name: "NA", element: "Na", residue: "NA", residueNumber: 1 }]);
    expect(sodium("charmm").topology).toEqual({ name: "SOD", count: 1 });
    expect(builtIn("gromacs").filter(({ beads }) => beads[0].name === "NA+").map(({ residues }) => residues[0])).toEqual(["ION", "NA+", "NA"]);
  });

  const BOX: [number, number, number] = [3, 3, 3];
  const row = (name: string, residue: string, residueNumber: number) => ({ name, residue, residueNumber });
  const beads: Structure = { title: "salt water", box: BOX, atoms: [row("NA", "ION", 1), row("W", "W", 2), row("CL", "ION", 3), row("W", "W", 4)], positions: Float64Array.from([0.5, 0.5, 0.5, 1, 1, 1, 2, 2, 2, 1.5, 1, 1]) };
  const { copies, unknown } = findMolecules(beads, builtIn("gromacs"));
  const placed = place(copies, BOX);
  it("puts four waters at a bead, and the ions where they are", () => {
    expect(unknown).toEqual([]);
    const report = check(copies, placed, BOX);
    // nm
    expect(report.beads.most).toBeLessThan(0.02);
    expect(report.bonds.most).toBeLessThan(0.002);
    expect(report.closest!.distance).toBeGreaterThan(0.15);
    expect([...placed.positions.subarray(0, 3)].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.5, 0.5, 0.5]);
  });
  it("writes water and ions in the order of their names", () => {
    const { structure, lines } = assemble(copies, placed, BOX, "salt water");
    expect(lines).toEqual([["CL", 1], ["NA", 1], ["SOL", 8]]);
    expect(structure.atoms.length).toBe(2 + 24);
    expect(structure.atoms.map(({ residueNumber }) => residueNumber).slice(0, 6)).toEqual([1, 2, 3, 3, 3, 4]);
  });
});
