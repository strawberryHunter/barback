import { describe, expect, it } from "vitest";
import { readStructure } from "./formats/structure";
import { ambiguousNitrogens, bondsFromDistance, extraBonds, hydrogensFromValence, prepare } from "./input";

/** A PDB of heavy atoms only, from "element x y z" lines. */
function pdb(lines: [string, number, number, number][], res = "LIG"): string {
  return lines
    .map(([el, x, y, z], i) =>
      `ATOM  ${String(i + 1).padStart(5)} ${(el + String(i)).padEnd(4)} ${res.padEnd(4)} ${String(1).padStart(4)}    ` +
      [x, y, z].map((v) => v.toFixed(3).padStart(8)).join("") + "  1.00  0.00          " + el.padStart(2),
    )
    .join("\n");
}

/** Flat ring of `n` atoms with the given bond length (Angstrom). */
function ring(n: number, d: number, el = "C"): [string, number, number, number][] {
  const r = d / (2 * Math.sin(Math.PI / n));
  return Array.from({ length: n }, (_, i) => [el, r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), 0]);
}

describe("bonds and hydrogens from the positions", () => {
  it("bonds atoms that are within the covalent radii", () => {
    const atoms = readStructure(pdb([["C", 0, 0, 0], ["C", 1.54, 0, 0], ["C", 5, 0, 0]])).atoms;
    expect(bondsFromDistance(atoms)).toEqual([[0, 1]]);
  });

  it("reads a bond length as a double or triple bond", () => {
    expect(extraBonds("C", "C", 1.54)).toBe(0);
    expect(extraBonds("C", "C", 1.39)).toBe(1); // aromatic
    expect(extraBonds("C", "C", 1.2)).toBe(2);
    expect(extraBonds("C", "O", 1.23)).toBe(1);
    expect(extraBonds("C", "Fe", 2)).toBe(0); // no reference length for this pair
  });

  it("gives benzene one hydrogen per carbon and cyclohexane two", () => {
    const benzene = readStructure(pdb(ring(6, 1.39)));
    expect(hydrogensFromValence(benzene.atoms, bondsFromDistance(benzene.atoms))).toEqual([1, 1, 1, 1, 1, 1]);
    const hexane = readStructure(pdb(ring(6, 1.53)));
    expect(hydrogensFromValence(hexane.atoms, bondsFromDistance(hexane.atoms))).toEqual([2, 2, 2, 2, 2, 2]);
  });

  it("keeps the hydrogen on an amide nitrogen next to a C=O", () => {
    // acetamide: C-C(=O)-N
    const s = readStructure(pdb([["C", 0, 0, 0], ["C", 1.52, 0, 0], ["O", 2.14, 1.07, 0], ["N", 2.1, -1.2, 0]]));
    expect(hydrogensFromValence(s.atoms, bondsFromDistance(s.atoms))).toEqual([3, 0, 0, 2]);
  });

  it("gives the nitrogen of pyridine no hydrogen", () => {
    // measured pyridine geometry: N-C 1.34 A, C-C 1.39 A
    const s = readStructure(
      pdb([
        ["N", 0, 1.414, 0],
        ["C", 1.1395, 0.7098, 0],
        ["C", 1.1961, -0.6809, 0],
        ["C", 0, -1.3863, 0],
        ["C", -1.1961, -0.6809, 0],
        ["C", -1.1395, 0.7098, 0],
      ]),
    );
    expect(hydrogensFromValence(s.atoms, bondsFromDistance(s.atoms))).toEqual([0, 1, 1, 1, 1, 1]);
  });

  it("says which nitrogens could be protonated instead of guessing", () => {
    // trimethylamine, drawn with three methyl groups
    const s = readStructure(pdb([["N", 0, 0, 0], ["C", 1.47, 0, 0], ["C", -0.7, 1.3, 0], ["C", -0.7, -0.7, 1.2]]));
    const bonds = bondsFromDistance(s.atoms);
    const counts = hydrogensFromValence(s.atoms, bonds);
    expect(counts).toEqual([0, 3, 3, 3]);
    expect(ambiguousNitrogens(s.atoms, bonds, counts)).toEqual([0]);
    expect(prepare(s).notes.some((n) => /read as neutral amines/.test(n))).toBe(true);
  });
});

describe("prepare", () => {
  const ligand = pdb([["C", 0, 0, 0], ["C", 1.54, 0, 0], ["O", 2.2, 1.1, 0]]);
  const water = `ATOM      4  OW  HOH     2      10.000  10.000  10.000  1.00  0.00           O
ATOM      5  HW1 HOH     2      10.900  10.300  10.000  1.00  0.00           H`;

  it("keeps the molecule and sets water aside", () => {
    const p = prepare(readStructure(`${ligand}\n${water}\nEND\n`, "x.pdb"));
    expect(p.molecules.map((m) => m.kind)).toEqual(["molecule", "solvent"]);
    expect(p.molecules[0].chem.atoms.map((a) => a.el)).toEqual(["C", "C", "O"]);
    expect(p.notes.some((n) => /set aside/.test(n))).toBe(true);
  });

  it("tells a protein from a small molecule and says to use martinize2", () => {
    const protein = `ATOM      1  N   ALA A   1       0.000   0.000   0.000  1.00  0.00           N
ATOM      2  CA  ALA A   1       1.458   0.000   0.000  1.00  0.00           C
ATOM      3  C   ALA A   1       2.009   1.420   0.000  1.00  0.00           C
ATOM      4  O   ALA A   1       1.251   2.390   0.000  1.00  0.00           O
ATOM      5  N   GLY A   2       3.332   1.550   0.000  1.00  0.00           N
ATOM      6  CA  GLY A   2       3.970   2.850   0.000  1.00  0.00           C`;
    const p = prepare(readStructure(`${protein}\nEND\n`, "x.pdb"));
    expect(p.molecules[0].kind).toBe("polymer");
    expect(p.notes.some((n) => /martinize2/.test(n))).toBe(true);
  });

  it("reads hydrogen counts from the hydrogens that are there", () => {
    const withH = `ATOM      1  C00 LIG     1       0.000   0.000   0.000  1.00  0.00           C
ATOM      2  C01 LIG     1       1.540   0.000   0.000  1.00  0.00           C
ATOM      3  H02 LIG     1      -0.360   1.020   0.000  1.00  0.00           H`;
    const p = prepare(readStructure(`${withH}\nEND\n`, "x.pdb"));
    expect(p.molecules[0].chem.atoms.map((a) => a.nH)).toEqual([1, 0]);
    expect(p.molecules[0].hydrogens).toEqual([[2], []]);
    expect(p.notes.some((n) => /no hydrogens/.test(n))).toBe(false);
  });

  it("uses the bonds of a topology, which has no positions", () => {
    const itp = `[ moleculetype ]
LIG 3
[ atoms ]
    1  opls_145  1  LIG  C00  1  -0.115  12.011
    2  opls_146  1  LIG  H01  1   0.115   1.008
    3  opls_154  1  LIG  O02  1  -0.500  15.999
[ bonds ]
    1  2  1
    1  3  1
`;
    const p = prepare(readStructure(itp, "x.itp"));
    expect(p.molecules[0].chem.atoms).toEqual([
      { el: "C", nH: 1 },
      { el: "O", nH: 0 },
    ]);
    expect(p.molecules[0].xyz).toEqual([]);
  });

  it("fails loudly when neither bonds nor positions are there", () => {
    const itp = `[ moleculetype ]
LIG 3
[ atoms ]
    1  opls_145  1  LIG  C00  1  -0.115  12.011
    2  opls_145  1  LIG  C01  1  -0.115  12.011
`;
    expect(() => prepare(readStructure(itp, "x.itp"))).toThrow(/neither bonds nor positions/);
  });
});
