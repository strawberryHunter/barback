import { describe, expect, it } from "vitest";
import { load, NAMES } from "../../../validation/backmap/molecules";
import type { RawStructure } from "../formats/structure";
import { bondsFromDistances, formula, handsOf, inOrderOf, matchOf, moleculeFrom, renumber, topologyFrom, type Topology } from "./molecule";
import type { Molecule } from "./shape";

/** The same molecule as a structure file gives it, in Angstrom. */
const raw = ({ atoms, positions }: Molecule, format: RawStructure["format"] = "pdb"): RawStructure => ({
  format,
  title: "",
  atoms: atoms.map(({ element, name, residue, residueNumber }, i) => ({ el: element, name, res: residue, resId: residueNumber, q: 0, xyz: [0, 1, 2].map((axis) => 10 * positions[3 * i + axis]) as [number, number, number] })),
  bonds: null,
  orders: null,
  notes: [],
});
const sorted = (bonds: readonly (readonly number[])[]) => bonds.map(([i, j]) => (i < j ? `${i} ${j}` : `${j} ${i}`)).sort();
/** The atoms in another order, and with other names. */
const shuffled = ({ atoms, bonds }: Pick<Molecule, "atoms" | "bonds">, order: number[], name: (i: number) => string): Topology => {
  const now = new Map(order.map((before, i) => [before, i]));
  return { name: "TOP", atoms: order.map((before, i) => ({ ...atoms[before], name: name(i) })), bonds: bonds.map(([i, j]) => [now.get(i)!, now.get(j)!]) };
};

describe("bonds from distances", () => {
  it.each(NAMES)("of %s are those RDKit has", (name) => {
    const { molecule } = load(name);
    expect(sorted(bondsFromDistances(molecule.atoms.map(({ element }) => element), raw(molecule).atoms.map(({ xyz }) => xyz)))).toEqual(sorted(molecule.bonds));
  });
});

describe("moleculeFrom", () => {
  const { molecule } = load("ibuprofen");
  it("reads a structure in Angstrom and gives nm", () => {
    const made = moleculeFrom(raw(molecule), "ibuprofen.pdb");
    expect(made.atoms).toEqual(molecule.atoms);
    made.positions.forEach((v, i) => expect(v).toBeCloseTo(molecule.positions[i], 10));
    expect(sorted(made.bonds)).toEqual(sorted(molecule.bonds));
  });
  it("wants hydrogens", () => {
    const whole = raw(molecule);
    expect(() => moleculeFrom({ ...whole, atoms: whole.atoms.filter(({ el }) => el !== "H") }, "a.pdb")).toThrow("a.pdb: the structure has no hydrogens.");
  });
  it("wants one whole molecule", () => {
    const cut = raw(molecule);
    cut.atoms.slice(0, 3).forEach((atom) => (atom.xyz = [atom.xyz[0] + 60, atom.xyz[1], atom.xyz[2]]));
    expect(() => moleculeFrom(cut, "a.pdb")).toThrow(/a\.pdb: the structure falls into \d+ pieces/);
  });
  it("does not take a topology for a structure", () => expect(() => moleculeFrom(raw(molecule, "itp"), "a.itp")).toThrow("a.itp: a topology has no positions."));
});

describe("topologyFrom", () => {
  it("reads atoms and bonds in the order of the file", () => {
    const topology = topologyFrom("[ moleculetype ]\nMEOH 3\n[ atoms ]\n1 c3 1 MEO C1 1 0.1 12.01\n2 oh 1 MEO O1 1 -0.6 16.0\n3 hc 1 MEO H1 1 0.0 1.008\n[ bonds ]\n1 2 1\n1 3 1\n");
    expect(topology).toEqual({
      name: "MEOH",
      atoms: [{ element: "C", name: "C1", residue: "MEO", residueNumber: 1 }, { element: "O", name: "O1", residue: "MEO", residueNumber: 1 }, { element: "H", name: "H1", residue: "MEO", residueNumber: 1 }],
      bonds: [[0, 1], [0, 2]],
    });
  });
});

describe("inOrderOf", () => {
  const { molecule } = load("polyhydroxybutyrate6");
  const count = molecule.atoms.length;

  it("matches atoms with the same names, whatever their order", () => {
    const order = Array.from({ length: count }, (_, i) => count - 1 - i);
    const made = inOrderOf(shuffled(molecule, order, (i) => molecule.atoms[order[i]].name), molecule);
    expect(made.from).toEqual(order);
    expect(made.leftOut).toBe(0);
    expect([...made.molecule.positions.subarray(0, 3)]).toEqual([...molecule.positions.subarray(3 * count - 3)]);
  });
  it("matches atoms with other names by their bonds", () => {
    const step = [7, 11, 13, 17].find((n) => count % n !== 0)!;
    const order = Array.from({ length: count }, (_, i) => (i * step) % count);
    const topology = shuffled(molecule, order, (i) => `X${i}`);
    const { molecule: made, from } = inOrderOf(topology, molecule);
    expect(made.name).toBe("TOP");
    expect(new Set(from).size).toBe(count);
    expect(made.atoms.map(({ element }) => element)).toEqual(from.map((a) => molecule.atoms[a].element));
    // The positions have come along: every bond of the topology is as long as a bond is, nm
    for (const [i, j] of made.bonds) {
      const length = Math.hypot(...[0, 1, 2].map((axis) => made.positions[3 * i + axis] - made.positions[3 * j + axis]));
      expect(length).toBeGreaterThan(0.09);
      expect(length).toBeLessThan(0.16);
    }
  });
  it("leaves out hydrogens that the topology does not have", () => {
    // A united-atom topology: no hydrogens at all
    const heavy = molecule.atoms.flatMap(({ element }, i) => (element === "H" ? [] : [i]));
    const bonds = molecule.bonds.filter((bond) => bond.every((a) => heavy.includes(a)));
    const topology = shuffled({ atoms: molecule.atoms, bonds }, heavy, (i) => `X${i}`);
    const { molecule: made, from, leftOut } = inOrderOf(topology, molecule);
    expect(from).toEqual(heavy);
    expect(leftOut).toBe(count - heavy.length);
    expect(made.positions.length).toBe(3 * heavy.length);
  });
  it("puts the missing hydrogens where the topology has fewer", () => {
    // Butane without one hydrogen at its second carbon, counted from the other end
    const butane: Molecule = { name: "butane", atoms: ["C", "C", "C", "C", ..."HHHHHHHHHH"].map((element, i) => ({ element, name: `${element}${i}`, residue: "BUT", residueNumber: 1 })), bonds: [[0, 1], [1, 2], [2, 3], [0, 4], [0, 5], [0, 6], [1, 7], [1, 8], [2, 9], [2, 10], [3, 11], [3, 12], [3, 13]], positions: Float64Array.from({ length: 42 }, (_, i) => i) };
    const radical = { atoms: butane.atoms, bonds: butane.bonds.filter(([, j]) => j !== 7) };
    const topology = shuffled(radical, [3, 2, 1, 0, 11, 12, 13, 9, 10, 8, 4, 5, 6], (i) => `X${i}`);
    const { from, leftOut } = inOrderOf(topology, butane);
    expect(leftOut).toBe(1);
    expect(new Set(from).size).toBe(13);
    const bonds = new Set(sorted(butane.bonds));
    for (const [i, j] of topology.bonds) expect(bonds.has([from[i], from[j]].sort((a, b) => a - b).join(" "))).toBe(true);
  });
  it("refuses another molecule", () => {
    const { atoms, bonds } = load("ibuprofen").molecule;
    expect(() => inOrderOf({ name: "IBU", atoms, bonds }, molecule)).toThrow(/^IBU: its topology \(C13H18O2, 33 bonds\) and the structure polyhydroxybutyrate6 \(C\d+H\d+O\d+, \d+ bonds\) are not the same molecule\.$/);
  });
});

describe("matchOf and renumber", () => {
  const { molecule } = load("ibuprofen");
  it("gives null for another molecule and the atoms for the same one", () => {
    expect(matchOf({ ...load("oleate").molecule, name: "OLE" }, molecule)).toBeNull();
    expect(matchOf({ ...molecule, name: "IBU" }, molecule)).toEqual(molecule.atoms.map((_, i) => i));
  });
  it("counts the atoms of beads anew, and lets atoms go that are no longer there", () => {
    const beads = [{ name: "A", atoms: [0, 1, 2], shares: [0.5, 0.25, 0.25] }, { name: "B", atoms: [3], shares: [1] }];
    // Atom 2 is gone; the others are counted backwards
    expect(renumber(beads, [3, 1, 0])).toEqual([{ name: "A", atoms: [2, 1], shares: [0.5 / 0.75, 0.25 / 0.75] }, { name: "B", atoms: [0], shares: [1] }]);
    expect(() => renumber(beads, [0, 1, 2])).toThrow("No atom is left that counts for the position of the bead B.");
  });
});

describe("formula and hands", () => {
  it("puts carbon and hydrogen first", () => expect(formula(["O", "H", "Cl", "C", "H", "C"].map((element) => ({ element })))).toBe("C2H2ClO"));
  it("gives mirror images opposite hands", () => {
    const { molecule } = load("polystyrene8");
    const mirrored = { ...molecule, positions: molecule.positions.map((v, i) => (i % 3 === 0 ? -v : v)) };
    expect(handsOf(molecule)).toHaveLength(8);
    expect(handsOf(mirrored)).toEqual(handsOf(molecule).map(({ atom, hand }) => ({ atom, hand: -hand })));
  });
});
