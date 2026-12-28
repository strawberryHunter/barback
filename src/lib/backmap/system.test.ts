import { describe, expect, it } from "vitest";
import { beadsAt, load } from "../../../validation/backmap/molecules";
import type { Structure } from "./gro";
import { readMap } from "./map";
import { place } from "./place";
import type { Molecule } from "./shape";
import { assemble, beadsOf, entryOf, findMolecules, type Entry } from "./system";
import { sketch } from "./shape.test";

const BOX: [number, number, number] = [5, 5, 5];

/** Two units of a chain, each a residue called UNI with the same atom names, and one atom more at the end. */
const names = ["C1", "H1", "H2", "C2", "H3", "O1"];
const chain: Molecule = {
  name: "dimer",
  atoms: [0, 1].flatMap((unit) => names.map((name) => ({ name, element: name[0], residue: "UNI", residueNumber: unit + 1 }))).concat({ name: "HT", element: "H", residue: "UNI", residueNumber: 2 }),
  bonds: [[0, 1], [0, 2], [0, 3], [3, 4], [3, 5], [3, 6], [6, 7], [6, 8], [6, 9], [9, 10], [9, 11], [9, 12]],
  positions: Float64Array.from({ length: 39 }, (_, i) => ((i * 37) % 11) / 20),
};
const perResidue = "[ molecule ]\nUNI\n[ martini ]\nA B\n[ atoms ]\n1 C1 A\n2 H1 A\n3 H2 !A\n4 C2 B\n5 H3 B\n6 O1 B\n";

describe("beadsOf", () => {
  it("takes a map for every residue of its name", () => {
    const { beads, residues } = beadsOf(chain, [readMap(perResidue)]);
    expect(residues).toEqual(["UNI", "UNI", "UNI", "UNI"]);
    expect(beads.map(({ name }) => name)).toEqual(["A", "B", "A", "B"]);
    expect(beads[2]).toEqual({ name: "A", atoms: [6, 7, 8], shares: [0.5, 0.5, 0] });
  });
  it("lets an atom at the end of the chain go along", () => {
    const last = beadsOf(chain, [readMap(perResidue)]).beads[3];
    expect(last.atoms).toEqual([9, 10, 11, 12]);
    expect(last.shares[3]).toBe(0);
  });
  it("takes a map of the whole molecule by the numbers in it", () => {
    const rows = chain.atoms.flatMap(({ name }, i) => (i === 4 ? [] : [`${i + 1} ${name} ${i < 6 ? "X" : "Y"}`]));
    const { beads, residues } = beadsOf(chain, [readMap(`[ martini ]\nX Y\n[ atoms ]\n${rows.join("\n")}\n`)]);
    expect(residues).toEqual(["", ""]);
    // Atom 5 is not in the list and goes along with the carbon it is bonded to
    expect(beads.map(({ atoms }) => atoms)).toEqual([[0, 1, 2, 3, 5, 4], [6, 7, 8, 9, 10, 11, 12]]);
  });
  it("says what is missing", () => {
    expect(() => beadsOf(chain, [])).toThrow("dimer: there is no map for its residue UNI. No .map file was given.");
    expect(() => beadsOf(chain, [readMap("[ molecule ]\nABC\n[ martini ]\nA\n[ atoms ]\n1 C1 A\n")])).toThrow("The maps given are for ABC.");
    expect(() => beadsOf(chain, [readMap("[ molecule ]\nUNI\n[ martini ]\nA\n[ atoms ]\n1 CA A\n2 CB A\n")])).toThrow("the map for UNI calls its atoms CA CB, but in the structure they are C1 H1 H2 C2 H3 …. The names have to be the same.");
  });
});

const water: Entry = { ...entryOf(sketch(["O 0 0 0", "H 0.1 0 0", "H -0.03 0.09 0"], [[0, 1], [0, 2]], "SOL"), [{ name: "W", atoms: [0, 1, 2], shares: [1, 0, 0] }], ["W"]), isSolvent: true, topology: { name: "SOL", count: 1 } };
const known = load("ibuprofen");
const ibuprofen = entryOf(known.molecule, known.beads);

/** A bead structure: water, ibuprofen cut by the edge of the box, something else twice, water */
function mixture(): { beads: Structure; whole: Float64Array } {
  const whole = beadsAt(known, known.molecule.positions, 4.9);
  const row = (name: string, residue: string, residueNumber: number) => ({ name, residue, residueNumber });
  return {
    whole,
    beads: {
      title: "test",
      box: BOX,
      atoms: [row("W", "W", 1), ...known.beads.map(({ name }) => row(name, "IBU", 2)), row("P1", "ODD", 3), row("P2", "ODD", 3), row("P1", "ODD", 4), row("P2", "ODD", 4), row("W", "W", 5)],
      positions: Float64Array.from([1, 1, 1, ...whole.map((v) => v - 5 * Math.floor(v / 5)), ...new Array<number>(12).fill(2), 3, 3, 3]),
    },
  };
}

describe("findMolecules", () => {
  const { beads, whole } = mixture();
  const { copies, unknown } = findMolecules(beads, [water, ibuprofen]);
  it("finds what it knows and counts what it does not", () => {
    expect(copies.map(({ kind }) => kind.molecule.name)).toEqual(["SOL", "ibuprofen", "SOL"]);
    expect(unknown).toEqual([{ residue: "ODD", beads: ["P1", "P2"], count: 2 }]);
  });
  it("puts a molecule together that the edge of the box has cut", () => {
    const found = copies[1].beads;
    const by = [0, 1, 2].map((axis) => Math.round((found[axis] - whole[axis]) / 5) * 5);
    found.forEach((v, i) => expect(v - by[i % 3]).toBeCloseTo(whole[i], 9));
  });
  it("prefers the longer of two molecules that fit", () => {
    const short = entryOf(known.molecule, known.beads.slice(0, 2));
    expect(findMolecules(beads, [short, water, ibuprofen]).copies[1].kind).toBe(ibuprofen);
  });
  it("does not take two short chains for a long one when they are far apart", () => {
    const { beads: both, residues } = beadsOf(chain, [readMap(perResidue)]);
    const long = entryOf(chain, both, residues);
    const unit: Molecule = { name: "unit", atoms: chain.atoms.slice(0, 6), bonds: chain.bonds.filter((bond) => bond.every((a) => a < 6)), positions: chain.positions.slice(0, 18) };
    const short = entryOf(unit, both.slice(0, 2), ["UNI", "UNI"]);
    const at = (gap: number): Structure => ({
      title: "chains",
      box: BOX,
      atoms: ["A", "B", "A", "B"].map((name, k) => ({ name, residue: "UNI", residueNumber: 1 + Math.floor(k / 2) })),
      // nm; the two beads of a unit are 0.3 apart, and the second unit starts `gap` after the first ends
      positions: Float64Array.from([1, 1, 1, 1.3, 1, 1, 1.3 + gap, 1, 1, 1.6 + gap, 1, 1]),
    });
    expect(findMolecules(at(0.4), [short, long]).copies.map(({ kind }) => kind.molecule.name)).toEqual(["dimer"]);
    expect(findMolecules(at(1.5), [short, long]).copies.map(({ kind }) => kind.molecule.name)).toEqual(["unit", "unit"]);
  });
});

describe("assemble", () => {
  const { beads } = mixture();
  const { copies } = findMolecules(beads, [water, ibuprofen]);
  const placed = place(copies, BOX, { rounds: 10 });
  const { structure, lines } = assemble(copies, placed, BOX, "all atoms");
  it("puts water last and counts the molecules", () => {
    expect(lines).toEqual([["ibuprofen", 1], ["SOL", 2]]);
    expect(structure.atoms.length).toBe(33 + 6);
    expect(structure.atoms.map(({ residueNumber }) => residueNumber)).toEqual([...new Array<number>(33).fill(1), 2, 2, 2, 3, 3, 3]);
  });
  it("moves the positions along", () => {
    expect([...structure.positions.subarray(0, 99)]).toEqual([...placed.positions.subarray(9, 108)]);
    expect([...structure.positions.subarray(99, 108)]).toEqual([...placed.positions.subarray(0, 9)]);
  });
});
