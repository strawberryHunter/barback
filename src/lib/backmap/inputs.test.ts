import { describe, expect, it } from "vitest";
import { load } from "../../../validation/backmap/molecules";
import { writeGro } from "./gro";
import { bare, entriesFrom, isOfBeads, looksLikeAtoms, partsOf, sortOut, topologiesIn, type Pool } from "./inputs";
import type { Molecule } from "./shape";
import { itpOf, pdbOf } from "./testing";

const BEADS_ITP = "[ moleculetype ]\nIBU 1\n[ atoms ]\n1 SC3 1 IBU C1 1 0 54\n2 TC5 1 IBU R2 2 0 36\n[ bonds ]\n1 2 1 0.3 5000\n";
const BEADS_GRO = "beads\n    3\n    1IBU     C1    1   1.000   1.000   1.000\n    1IBU     R2    2   1.350   1.000   1.000\n    2W        W    3   2.000   2.000   2.000\n   4.00000   4.00000   4.00000\n";

const ibuprofen = load("ibuprofen").molecule;
const atomsGro = (molecule: Molecule) => writeGro({ title: "atoms", atoms: molecule.atoms, positions: molecule.positions, box: [5, 5, 5] });

describe("sortOut", () => {
  it("knows beads from atoms in a .gro file", () => {
    expect(sortOut({ name: "system.gro", text: BEADS_GRO })).toMatchObject({ is: "beads", structure: { box: [4, 4, 4] } });
    const sorted = sortOut({ name: "one.gro", text: atomsGro(ibuprofen) });
    expect(sorted.is === "atoms" && sorted.molecule.atoms.length).toBe(33);
  });
  it("reads a structure with all atoms", () => {
    const sorted = sortOut({ name: "ibuprofen.pdb", text: pdbOf(ibuprofen) });
    expect(sorted.is === "atoms" && sorted.molecule.bonds.length).toBe(ibuprofen.bonds.length);
  });
  it("reads maps and topologies of atoms, and leaves topologies of beads", () => {
    expect(sortOut({ name: "a.map", text: "[ martini ]\nA\n[ atoms ]\n1 C1 A\n" }).is).toBe("map");
    const sorted = sortOut({ name: "ibu.itp", text: itpOf(ibuprofen, "IBU") });
    expect(sorted.is === "topology" && sorted.topologies.map(({ name, atoms }) => [name, atoms.length])).toEqual([["IBU", 33]]);
    expect(sortOut({ name: "ibu_cg.itp", text: BEADS_ITP })).toEqual({ is: "ignored", name: "ibu_cg.itp", why: "It holds no molecule with all its atoms. A topology of beads is not needed here." });
  });
  it("says why a file is of no use", () => {
    expect(sortOut({ name: "notes.txt", text: "hello" })).toMatchObject({ is: "ignored", why: expect.stringContaining("This page reads a .gro file of beads") });
    expect(sortOut({ name: "bad.map", text: "[ atoms ]\n1 C A\n" })).toMatchObject({ is: "ignored", why: "The .map file has no [ martini ] section with the names of the beads." });
    const heavy = { ...ibuprofen, atoms: ibuprofen.atoms.filter(({ element }) => element !== "H") };
    expect(sortOut({ name: "heavy.pdb", text: pdbOf({ ...heavy, positions: ibuprofen.positions }) })).toMatchObject({ is: "ignored", why: expect.stringContaining("heavy.pdb: the structure has no hydrogens.") });
  });
  it("takes the name of a file without folder and ending", () => expect(bare("folder/my.molecule.pdb")).toBe("my.molecule"));
});

describe("beads or atoms", () => {
  it("sees whether particles are a bond apart", () => {
    expect(looksLikeAtoms(ibuprofen)).toBe(true);
    expect(looksLikeAtoms({ atoms: new Array(50).fill({ name: "W", residue: "W", residueNumber: 1 }), positions: Float64Array.from({ length: 150 }, (_, i) => (i % 3 === 0 ? 0.47 * Math.floor(i / 3) : 0)) })).toBe(false);
  });
  it("takes a topology without masses, or with heavy particles only, for beads", () => {
    expect(isOfBeads(BEADS_ITP)).toBe(true);
    expect(isOfBeads("[ moleculetype ]\nW 1\n[ atoms ]\n1 W 1 W W 1 0\n")).toBe(true);
    expect(isOfBeads(itpOf(ibuprofen, "IBU"))).toBe(false);
    // United atoms: no hydrogen, but light
    expect(isOfBeads("[ moleculetype ]\nETH 3\n[ atoms ]\n1 CH3 1 ETH C1 1 0 15.035\n2 CH3 1 ETH C2 2 0 15.035\n")).toBe(false);
  });
  it("finds every molecule of atoms in a file", () => {
    const found = topologiesIn(`; a comment\n#define X\n${BEADS_ITP}\n${itpOf(ibuprofen, "IBU")}\n${itpOf(load("oleate").molecule, "OLE")}`);
    expect(found.map(({ name }) => name)).toEqual(["IBU", "OLE"]);
  });
});

describe("partsOf", () => {
  it("names the molecules of atoms, ions among them, and leaves those of beads", () => {
    const text = `${itpOf(ibuprofen, "IBU")}\n[ moleculetype ]\nCLA 1\n[ atoms ]\n1 CLA 1 CLA CLA 1 -1 35.45\n\n${BEADS_ITP.replace("IBU 1", "IBUCG 1")}`;
    expect(partsOf(text)).toEqual({ molecules: ["IBU", "CLA"], hasDefaults: false, hasTypes: false, isSystem: false });
  });
  it("knows a force field and the topology of a whole system", () => {
    expect(partsOf("[ defaults ]\n1 2 yes 0.5 0.8333\n[ atomtypes ]\nc3 12.01 0 A 0.34 0.45\n")).toEqual({ molecules: [], hasDefaults: true, hasTypes: true, isSystem: false });
    expect(partsOf('#include "x.itp"\n[ system ]\nwater\n[ molecules ]\nSOL 3\n').isSystem).toBe(true);
  });
  it("makes a file of a force field or of ions a topology to include", () => {
    expect(sortOut({ name: "forcefield.itp", text: "[ defaults ]\n1 2 yes 0.5 0.8333\n" })).toMatchObject({ is: "topology", topologies: [], parts: { hasDefaults: true } });
  });
});

describe("entriesFrom", () => {
  const known = load("ibuprofen");
  const map = { name: "ibuprofen.map", map: { beads: known.beads.map(({ name, atoms, shares }) => ({ name, atoms: [...atoms], shares: [...shares] })), atoms: ibuprofen.atoms.map(({ name }, i) => ({ number: i + 1, name })) } };
  const structure = { name: "ibuprofen.pdb", molecule: ibuprofen };
  /** Where the beads of an entry are, nm */
  const centres = (beads: typeof known.beads, { positions }: Molecule) => beads.map(({ atoms, shares }) => [0, 1, 2].map((axis) => atoms.reduce((sum, a, k) => sum + shares[k] * positions[3 * a + axis], 0)));

  it("makes a molecule of a structure and a map", () => {
    const { made, missing } = entriesFrom({ atoms: [structure], maps: [map], topologies: [] });
    expect(missing).toEqual([]);
    expect(made[0].files).toEqual(["ibuprofen.pdb", "ibuprofen.map"]);
    expect(made[0].notes).toEqual(["Without a topology the atoms keep the order and the names of ibuprofen.pdb."]);
    expect(made[0].entry.topology).toEqual({ name: "MOL", count: 1 });
    expect(made[0].entry.beads.map(({ name }) => name)).toEqual(known.beads.map(({ name }) => name));
  });

  it("gives it the order of its topology, and the beads go along", () => {
    const count = ibuprofen.atoms.length;
    const order = Array.from({ length: count }, (_, i) => (i * 5) % count);
    const now = new Map(order.map((before, i) => [before, i]));
    const topology = { name: "IBU", atoms: order.map((before, i) => ({ ...ibuprofen.atoms[before], name: `X${i}`, residue: "IBU" })), bonds: ibuprofen.bonds.map(([i, j]) => [now.get(i)!, now.get(j)!] as [number, number]) };
    const pool: Pool = { atoms: [structure], maps: [map], topologies: [{ name: "other.itp", topology: { ...load("oleate").molecule, name: "OLE" } }, { name: "ibu.itp", topology }] };
    const { made } = entriesFrom(pool);
    const { entry, files, notes } = made[0];
    expect(files).toEqual(["ibuprofen.pdb", "ibuprofen.map", "ibu.itp"]);
    expect(notes).toEqual([]);
    expect(entry.topology.name).toBe("IBU");
    expect(entry.molecule.atoms.map(({ name }) => name).slice(0, 3)).toEqual(["X0", "X1", "X2"]);
    // The map counts the atoms as the structure does; the beads are where they were all the same
    const [before, after] = [centres(known.beads, ibuprofen), centres(entry.beads, entry.molecule)];
    before.forEach((centre, b) => centre.forEach((v, axis) => expect(after[b][axis]).toBeCloseTo(v, 9)));
  });

  it("takes a map that calls the atoms as the topology does", () => {
    const { molecule } = load("polypropylene24");
    // The structure has other names, and all atoms in one residue
    const given = { ...molecule, atoms: molecule.atoms.map(({ element }, i) => ({ element, name: `${element}${i + 1}`, residue: "LIG", residueNumber: 1 })) };
    const unit = ["C1", "C2", "C3", "H11", "H12", "H21", "H31", "H32", "H33"];
    const perResidue = { name: "prp.map", map: { molecule: "PRP", beads: [{ name: "B", atoms: unit.map((_, k) => k), shares: unit.map(() => 1 / 9) }], atoms: unit.map((name, k) => ({ number: k + 1, name })) } };
    const { made, missing } = entriesFrom({ atoms: [{ name: "chain.pdb", molecule: given }], maps: [perResidue], topologies: [{ name: "chain.itp", topology: { name: "PP24", atoms: molecule.atoms, bonds: molecule.bonds } }] });
    expect(missing).toEqual([]);
    expect(made[0].entry.beads.length).toBe(24);
    expect(made[0].entry.residues).toEqual(new Array(24).fill("PRP"));
    expect(made[0].entry.topology.name).toBe("PP24");
  });

  it("leaves out hydrogens that the topology does not have, and says so", () => {
    const gone = ibuprofen.atoms.findIndex(({ element }) => element === "H");
    const kept = ibuprofen.atoms.flatMap((_, i) => (i === gone ? [] : [i]));
    const now = new Map(kept.map((before, i) => [before, i]));
    const topology = { name: "IBU", atoms: kept.map((i) => ibuprofen.atoms[i]), bonds: ibuprofen.bonds.filter((bond) => !bond.includes(gone)).map(([i, j]) => [now.get(i)!, now.get(j)!] as [number, number]) };
    const { made } = entriesFrom({ atoms: [structure], maps: [map], topologies: [{ name: "ibu.itp", topology }] });
    expect(made[0].notes).toEqual(["1 hydrogen of ibuprofen.pdb is not in the topology and was left out."]);
    expect(made[0].entry.molecule.atoms.length).toBe(32);
    expect(made[0].entry.beads.flatMap(({ atoms }) => atoms).sort((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, i) => i));
    for (const { shares } of made[0].entry.beads) expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 12);
  });

  it("says what a structure still needs", () => {
    const { made, missing } = entriesFrom({ atoms: [structure], maps: [], topologies: [] });
    expect(made).toEqual([]);
    expect(missing).toEqual([{ name: "ibuprofen.pdb", why: "MOL: there is no map for its 33 atoms. No .map file was given." }]);
  });
});
