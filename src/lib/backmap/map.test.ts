import { describe, expect, it } from "vitest";
import { readMap } from "./map";

const LIPID = `; a comment
[ molecule ]
LIP
[ martini ]
NC3 PO4 GL1
[ mapping ]
charmm36
[ atoms ]
    1  N    NC3
    2  C12  NC3 NC3 NC3 PO4
    3  P    PO4 ; the phosphate
    4  H1   !PO4
    5  C1
`;

describe("readMap", () => {
  const { molecule, beads, atoms } = readMap(LIPID);
  it("reads the molecule and its atoms", () => {
    expect(molecule).toBe("LIP");
    expect(atoms).toEqual([{ number: 1, name: "N" }, { number: 2, name: "C12" }, { number: 3, name: "P" }, { number: 4, name: "H1" }, { number: 5, name: "C1" }]);
  });
  it("shares an atom between the beads it is listed with", () => {
    expect(beads[0].atoms).toEqual([0, 1]);
    expect(beads[0].shares[0]).toBeCloseTo(1 / 1.75);
    expect(beads[0].shares[1]).toBeCloseTo(0.75 / 1.75);
  });
  it("takes atoms with an exclamation mark along without counting them", () => {
    expect(beads[1].atoms).toEqual([1, 2, 3]);
    expect(beads[1].shares).toEqual([0.2, 0.8, 0]);
  });
  it("allows a bead without atoms, a virtual site", () => expect(beads[2]).toEqual({ name: "GL1", atoms: [], shares: [] }));
  it.each([
    ["no beads", "[ atoms ]\n1 C A\n", "has no [ martini ] section"],
    ["a bead that is not listed", "[ martini ]\nA\n[ atoms ]\n1 C B\n", "Atom C of the .map file belongs to B"],
    ["a line that is no atom", "[ martini ]\nA\n[ atoms ]\nC 1 A\n", "Line 4 of the .map file is no atom"],
    ["two beads of one name", "[ martini ]\nA A\n[ atoms ]\n1 C A\n", "two beads called A"],
    ["beads without any atoms", "[ martini ]\nA\n[ atoms ]\n1 C\n", "No bead of the .map file has atoms."],
    ["a bead whose atoms do not count", "[ martini ]\nA\n[ atoms ]\n1 C !A\n", "No atom of the .map file counts for the position of A."],
  ])("explains %s", (_, text, message) => expect(() => readMap(text)).toThrow(message));
});
