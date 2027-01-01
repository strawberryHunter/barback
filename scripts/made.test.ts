import { describe, expect, it } from "vitest";
import { piecesOf } from "./made";

const atoms = (n: number) => `[ atoms ]\n; nr type\n${Array.from({ length: n }, (_, i) => `  ${i + 1}  TC5`).join("\n")}\n`;

describe("piecesOf", () => {
  it("finds one piece where bonds, constraints and virtual sites reach every bead", () => {
    const itp = `${atoms(7)}[ bonds ]\n 1 2 1 0.3 17000 ; mapped\n[ constraints ]\n 2 3 1 0.3\n 2 4 1 0.3\n 3 4 1 0.3\n[ virtual_sites3 ]\n 5 2 3 4 1 0.5 0.5\n 6 2 3 4 4 0.5 0.5 0.1\n[ virtual_sitesn ]\n 7 1 2 3 4\n`;
    expect(piecesOf(itp)).toBe(1);
  });

  it("counts a bead and a ring that nothing joins as pieces of their own", () => {
    expect(piecesOf(atoms(3))).toBe(3);
    expect(piecesOf(`${atoms(5)}[ constraints ]\n 1 2 1 0.3\n 3 4 1 0.3\n 4 5 1 0.3\n[ exclusions ]\n 1 3\n`)).toBe(2);
  });

  it("does not take the function of a site for a bead, and refuses a bead that is not there", () => {
    expect(piecesOf(`${atoms(4)}[ constraints ]\n 2 3 1 0.3\n[ virtual_sitesn ]\n 4 1 2 3\n`)).toBe(2);
    expect(() => piecesOf(`${atoms(2)}[ bonds ]\n 1 9 1 0.3 17000\n`)).toThrow(/bead 9/);
  });
});
