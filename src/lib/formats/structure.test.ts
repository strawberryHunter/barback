import { describe, expect, it } from "vitest";
import { elementFromMass, elementFromName, formatOf, readStructure, readStructures } from "./structure";

const PDB = `REMARK LIGPARGEN GENERATED PDB FILE
TITLE     1-ethylnaphthalene
ATOM      1  C00 ENAPH   1       1.000   1.000   0.000
ATOM      2  C01 ENAPH   1      -0.523   1.000   0.000
ATOM      3  CL1 LIG     1       2.000   1.000   0.000
ATOM      4  H02 ENAPH   1       1.300   2.000   0.500
CONECT    1    2    3    4
END
`;

const GRO = `ENAPH in water
    3
    1ENAPH  C00    1   0.796   1.112   3.709
    1ENAPH  H01    2   0.666   1.033   3.729
    2SOL     OW    3   0.571   1.082   3.835
   4.00000   4.00000   4.00000
`;

const MOL = `benzene
  Barback

  2  1  0  0  0  0            999 V2000
    0.0000    0.0000    0.0000 C   0  0
    1.4000    0.0000    0.0000 O   0  5
  1  2  2  0
M  CHG  1   2  -1
M  END
`;

const MOL2 = `@<TRIPOS>MOLECULE
ethanol
 3 2 1 0 0
SMALL
@<TRIPOS>ATOM
      1 C1   0.0000 0.0000 0.0000 C.3   1 LIG  0.0000
      2 C2   1.5000 0.0000 0.0000 C.3   1 LIG  0.0000
      3 O1   2.0000 1.0000 0.0000 O.3   1 LIG  0.0000
@<TRIPOS>BOND
     1    1    2 1
     2    2    3 ar
`;

const ITP = `[ moleculetype ]
LIG 3
[ atoms ]
;  nr  type  resnr  residue  atom  cgnr  charge  mass
    1  opls_145  1  LIG  C00  1  -0.115  12.011
    2  opls_146  1  LIG  H01  1   0.115   1.008
    3  opls_156  1  LIG  BR1  1   0.000  79.904
[ bonds ]
    1  2  1
    1  3  1
`;

describe("readStructure", () => {
  it("reads a LigParGen PDB with its CONECT records", () => {
    const s = readStructure(PDB, "ENAPH.pdb");
    expect(s.format).toBe("pdb");
    expect(s.title).toBe("1-ethylnaphthalene");
    expect(s.atoms.map((a) => a.el)).toEqual(["C", "C", "Cl", "H"]);
    expect(s.atoms[0].xyz).toEqual([1, 1, 0]);
    expect(s.atoms[0].res).toBe("ENAP"); // the residue field is four characters wide
    expect(s.bonds).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
    ]);
  });

  it("reads a .gro file and turns nm into Angstrom", () => {
    const s = readStructure(GRO, "conf.gro");
    expect(s.atoms.map((a) => a.el)).toEqual(["C", "H", "O"]);
    expect(s.atoms[0].xyz[2]).toBeCloseTo(37.09, 6);
    expect(s.bonds).toBeNull();
    expect(s.notes[0]).toMatch(/no elements/);
  });

  it("reads a V2000 MOL file with its bond orders and charges", () => {
    const s = readStructure(MOL, "x.mol");
    expect(s.atoms.map((a) => a.el)).toEqual(["C", "O"]);
    expect(s.atoms[1].q).toBe(-1);
    expect(s.bonds).toEqual([[0, 1]]);
    expect(s.orders).toEqual([2]);
  });

  it("reads a mol2 file, aromatic bonds as order 4", () => {
    const s = readStructure(MOL2, "x.mol2");
    expect(s.title).toBe("ethanol");
    expect(s.atoms.map((a) => a.el)).toEqual(["C", "C", "O"]);
    expect(s.orders).toEqual([1, 4]);
  });

  it("reads a GROMACS topology, elements from the masses", () => {
    const s = readStructure(ITP, "LIG.itp");
    expect(s.title).toBe("LIG");
    expect(s.atoms.map((a) => a.el)).toEqual(["C", "H", "Br"]);
    expect(s.bonds).toEqual([
      [0, 1],
      [0, 2],
    ]);
    expect(s.notes.some((n) => /no positions/.test(n))).toBe(true);
  });

  it("finds the format from the content when the name does not say", () => {
    expect(readStructure(PDB).format).toBe("pdb");
    expect(readStructure(MOL2).format).toBe("mol2");
    expect(readStructure(ITP).format).toBe("itp");
    expect(readStructure(GRO).format).toBe("gro");
    expect(readStructure("2\ntwo atoms\nC 0 0 0\nO 1 0 0\n").format).toBe("xyz");
    expect(formatOf("a.pdb")).toBe("pdb");
    expect(formatOf("a.csv")).toBeNull();
  });

  it("says what is wrong instead of guessing", () => {
    expect(() => readStructure("hello\n")).toThrow(/not a structure Barback can read/);
    expect(() => readStructure("REMARK nothing\n", "x.pdb")).toThrow(/no ATOM or HETATM/);
    expect(() => readStructure(ITP.replace("  12.011", ""), "x.itp")).toThrow(/no mass column/);
    expect(() => readStructure(MOL.replace("V2000", "V3000"), "x.mol")).toThrow(/only V2000/);
    expect(() => elementFromMass(50)).toThrow(/no element has mass/);
  });

  it("reads elements from names and masses", () => {
    expect(elementFromName("CL1", "LIG", true)).toBe("Cl");
    expect(elementFromName("CL1", "LIG", false)).toBe("Cl"); // one column late, still chlorine
    expect(elementFromName("NA", "LIG", false)).toBe("N"); // one column late: the PDB rule decides
    expect(elementFromName("NA", "NA", true)).toBe("Na");
    expect(elementFromName(" C00", "ENAPH", false)).toBe("C");
    expect(elementFromName("CA", "ALA", true)).toBe("C"); // alpha carbon, not calcium
    expect(elementFromName("CA", "CAL", true)).toBe("Ca");
    expect(elementFromName("1HB", "ALA", false)).toBe("H");
    expect(elementFromMass(12.011)).toBe("C");
    expect(elementFromMass(35.453)).toBe("Cl");
    expect(() => elementFromName("123", "", true)).toThrow(/no letters/);
    expect(() => elementFromName("Xx", "", true)).toThrow(/starts with no element/);
  });

  it("reads every molecule from multi-entry SDF and MOL2 files", () => {
    const sdf2 = `${MOL}$$$$\n${MOL.replace("benzene", "phenoxide")}$$$$\n`;
    const fromSdf = readStructures(sdf2, "batch.sdf");
    expect(fromSdf).toHaveLength(2);
    expect(fromSdf.map((s) => s.title)).toEqual(["benzene", "phenoxide"]);

    const mol2Batch = `${MOL2}\n${MOL2.replace("ethanol", "methanol")}`;
    const fromMol2 = readStructures(mol2Batch, "batch.mol2");
    expect(fromMol2).toHaveLength(2);
    expect(fromMol2.map((s) => s.title)).toEqual(["ethanol", "methanol"]);
  });
});
