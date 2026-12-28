import { describe, expect, it } from "vitest";
import { pasted, pastedFilename } from "./paste";

describe("pasted text", () => {
  it("knows a structure file by what it looks like", () => {
    expect(pastedFilename("HEADER\nATOM      1  C1  MOL     1       0.000   0.000   0.000\nEND\n")).toBe("pasted.pdb");
    expect(pastedFilename("HETATM    1  O   HOH     1       0.000   0.000   0.000\n")).toBe("pasted.pdb");
    expect(pastedFilename("2244\n  -OEChem-\n\n  2  1  0     0  0  0  0  0  0999 V2000\n    0.0 0.0 0.0 C\nM  END\n$$$$\n")).toBe("pasted.sdf");
    expect(pastedFilename("@<TRIPOS>MOLECULE\nMOL\n 1 0\n@<TRIPOS>ATOM\n")).toBe("pasted.mol2");
    expect(pastedFilename("water\n    3\n    1SOL     OW    1   0.126   1.624   1.679\n    1SOL    HW1    2   0.190   1.661   1.747\n    1SOL    HW2    3   0.177   1.568   1.613\n   1.86206   1.86206   1.86206\n")).toBe("pasted.gro");
    expect(pastedFilename("3\nwater\nO 0.0 0.0 0.0\nH 0.96 0.0 0.0\nH -0.24 0.93 0.0\n")).toBe("pasted.xyz");
    expect(pastedFilename("; a model\n[ moleculetype ]\n MOL 1\n[ atoms ]\n 1 C1 1 MOL B1 1 0\n")).toBe("pasted.itp");
    expect(pastedFilename("ibuprofen")).toBeNull();
    expect(pastedFilename("3\nthree lines\nbut no atoms\n")).toBeNull();
  });

  it("takes one short line as something to look up, and leaves prose alone", () => {
    expect(pasted("  CC(=O)Oc1ccccc1C(=O)O \n")).toEqual({ kind: "query", query: "CC(=O)Oc1ccccc1C(=O)O" });
    expect(pasted("caffeine")).toEqual({ kind: "query", query: "caffeine" });
    expect(pasted("ATOM      1  C1  MOL     1       0.000   0.000   0.000\n")).toEqual({ kind: "file", filename: "pasted.pdb" });
    expect(pasted("two lines\nof notes")).toBeNull();
    expect(pasted("x".repeat(201))).toBeNull();
    expect(pasted("   ")).toBeNull();
  });
});
