import { describe, expect, it } from "vitest";
import { readGro, writeGro } from "./gro";

const TWO = "two waters\n    2\n    1W        W    1   0.123   4.567  -0.890\n    2W        W    2   1.000   2.000   3.000\n   5.00000   6.00000   7.00000\n";

describe("readGro", () => {
  it("reads names, positions in nm and the box", () => {
    const { title, atoms, positions, box } = readGro(TWO);
    expect(title).toBe("two waters");
    expect(atoms).toEqual([{ name: "W", residue: "W", residueNumber: 1 }, { name: "W", residue: "W", residueNumber: 2 }]);
    expect([...positions]).toEqual([0.123, 4.567, -0.89, 1, 2, 3]);
    expect(box).toEqual([5, 6, 7]);
  });
  it("reads more decimals and ignores velocities", () => {
    const line = `    1ABCDE  C12    1${["0.12345", "1.23456", "-2.34567"].map((v) => v.padStart(10)).join("")}${["0.1234567", "0.0000000", "0.0000000"].map((v) => v.padStart(11)).join("")}`;
    expect([...readGro(`x\n1\n${line}\n1 1 1\n`).positions]).toEqual([0.12345, 1.23456, -2.34567]);
  });
  it.each([
    ["the number of atoms", TWO.replace("    2\n", "none\n"), 'not "none"'],
    ["a file that ends early", TWO.split("\n").slice(0, 3).join("\n"), "says 2 atoms, but it ends"],
    ["a position that is no number", TWO.replace("4.567", "  nan"), "Line 3 of the .gro file has no position"],
    ["a box that is no box", TWO.replace("5.00000   6.00000   7.00000", "none"), "is no box"],
    ["a zero-volume box", TWO.replace("5.00000   6.00000   7.00000", "0 0 0"), "zero volume"],
    ["a singular skewed box", TWO.replace("5.00000   6.00000   7.00000", "4 4 0 0 0 0 0 1 1"), "zero volume"],
  ])("explains %s", (_, text, message) => expect(() => readGro(text)).toThrow(message));
  it("reads and writes a 9-number triclinic box without losing precision", () => {
    const dodec = "   4.00000   4.00000   2.82843   0.00000   0.00000   0.00000   0.00000   2.00000   2.00000";
    const gro = TWO.replace("   5.00000   6.00000   7.00000", dodec);
    const parsed = readGro(gro);
    expect(parsed.box).toHaveLength(9);
    expect(parsed.box).toEqual([4, 4, 2.82843, 0, 0, 0, 0, 2, 2]);
    expect(writeGro(parsed)).toBe(gro);
  });
});

describe("writeGro", () => {
  it("writes what it has read", () => expect(writeGro(readGro(TWO))).toBe(TWO));
  it("keeps the columns when numbers and names are long", () => {
    const text = writeGro({ title: "a\nb", atoms: [{ name: "LONGNAME", residue: "RESIDUE", residueNumber: 123456 }], positions: Float64Array.of(1, 2, 3), box: [10, 10, 10] });
    expect(text.split("\n")[0]).toBe("a b");
    expect(text.split("\n")[2]).toBe("23456RESIDLONGN    1   1.000   2.000   3.000");
  });
});
