import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readStructure } from "./formats/structure";
import { prepare } from "./input";
import { writeMolfile } from "./molfile";
import { perceive } from "./perceive";

/** Ibuprofen as Barback reads it: the heavy atoms, their bonds and their positions in angstroms. */
function ibuprofen() {
  const { molecules } = prepare(readStructure(readFileSync("public/example/ibuprofen.pdb", "utf8"), "ibuprofen.pdb"));
  const m = molecules[0];
  if (m.kind !== "molecule") throw new Error("the example is not a molecule");
  return m;
}

describe("writeMolfile", () => {
  it("writes a molfile that Barback itself reads back as the same molecule", () => {
    const m = ibuprofen();
    const text = writeMolfile(m.chem, m.xyz, "Ibuprofen");
    const back = readStructure(text, "out.mol");
    expect(back.format).toBe("mol");
    expect(back.title).toBe("Ibuprofen");
    expect(back.atoms.map((a) => a.el)).toEqual(m.chem.atoms.map((a) => a.el));
    expect(back.bonds?.length).toBe(m.chem.bonds.length);
    expect(back.orders).toEqual(m.chem.order);
    // the positions survive to the four decimals a molfile holds
    back.atoms.forEach((a, i) => [0, 1, 2].forEach((k) => expect(a.xyz[k]).toBeCloseTo(m.xyz[i][k], 3)));
  });

  it("writes the counts line and the atoms a reader expects", () => {
    const m = ibuprofen();
    const lines = writeMolfile(m.chem, m.xyz).split("\n");
    expect(lines[3]).toBe(`${`${m.chem.atoms.length}`.padStart(3)}${`${m.chem.bonds.length}`.padStart(3)}  0  0  0  0  0  0  0  0999 V2000`);
    expect(lines[4].slice(31, 34)).toBe("C  ");
    expect(lines.at(-2)).toBe("M  END");
  });

  it("puts a charge on the atom line and in the charge block", () => {
    const chem = perceive({
      atoms: [
        { el: "C", nH: 3 },
        { el: "N", nH: 3 },
      ],
      bonds: [[0, 1]],
    });
    chem.q[1] = 1;
    const text = writeMolfile(chem, []);
    expect(text).toContain("M  CHG  1   2   1");
    expect(text.split("\n")[5]).toContain("N   0  3"); // 3 is the V2000 code for +1
  });

  it("writes a molecule that has no positions at the origin", () => {
    const chem = perceive({ atoms: [{ el: "C", nH: 4 }], bonds: [] });
    expect(writeMolfile(chem, []).split("\n")[4].startsWith("    0.0000    0.0000    0.0000 C")).toBe(true);
  });

  it("refuses positions that do not belong to the molecule", () => {
    const m = ibuprofen();
    expect(() => writeMolfile(m.chem, m.xyz.slice(1))).toThrow(/15 heavy atoms but 14 positions/);
  });
});
