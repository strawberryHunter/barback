import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Overview } from "./backmap/job";
import { BACK_ACCEPT, BACK_EXAMPLES, counted, headOf, kindCells, meantForBack, roleOf, slotOf, wasMoved, withFiles } from "./backpage";

const overview: Overview = {
  beads: { file: "melt.gro", count: 1160 },
  rows: [{ name: "PS8", molecules: 40, atoms: 136, files: ["ps8.pdb", "ps8.map"], notes: [], isBuiltIn: false }],
  unknown: [],
  troubles: [{ file: "broken.itp", why: "It has no [ atoms ]." }],
  known: 1160,
  left: 0,
  atoms: 5440,
};

describe("the page of the way back", () => {
  it("lets a new file take the place of an older one of the same name", () => {
    const before = [{ name: "a.gro", text: "old" }, { name: "b.map", text: "b" }];
    expect(withFiles(before, [{ name: "c.pdb", text: "c" }, { name: "a.gro", text: "new" }, { name: "a.gro", text: "twice" }])).toEqual([{ name: "b.map", text: "b" }, { name: "c.pdb", text: "c" }, { name: "a.gro", text: "new" }]);
  });

  it("sends a drop with a .map file to the way back", () => {
    expect(meantForBack(["system.gro", "LIPID.MAP"])).toBe(true);
    expect(meantForBack(["ibuprofen.pdb"])).toBe(false);
    expect(BACK_ACCEPT.split(",")).toEqual(expect.arrayContaining([".gro", ".pdb", ".map", ".itp", ".top"]));
  });

  it("says what each file was taken as", () => {
    expect(roleOf("melt.gro", overview)).toEqual({ kind: "beads", says: "1,160 beads" });
    expect(roleOf("ps8.map", overview)).toEqual({ kind: "molecule", says: "PS8" });
    expect(roleOf("broken.itp", overview)).toEqual({ kind: "trouble", says: "It has no [ atoms ]." });
    expect(roleOf("notes.txt", overview)).toEqual({ kind: "unused", says: "not used" });
    expect(roleOf("melt.gro", null).kind).toBe("unused");
  });

  it("counts in words", () => {
    expect([counted(1, "bead"), counted(1160, "bead"), counted(2, "molecule of water", "molecules of water")]).toEqual(["1 bead", "1,160 beads", "2 molecules of water"]);
  });

  it("shows the head of a long file and says how much is left out", () => {
    expect(headOf("a\nb\nc\nd\n", 2)).toEqual({ head: "a\nb\n", more: 2 });
    expect(headOf("a\nb\nc", 2)).toEqual({ head: "a\nb\n", more: 1 });
    expect(headOf("a\nb\n", 2)).toEqual({ head: "a\nb\n", more: 0 });
    expect(headOf("a", 5)).toEqual({ head: "a", more: 0 });
  });

  it("offers examples whose files are there", () => {
    for (const { files } of BACK_EXAMPLES) for (const file of files) expect(existsSync(new URL(`../../public/example/${file}`, import.meta.url)), file).toBe(true);
  });
});

describe("the table by molecule", () => {
  it("writes a row for one kind of molecule, with a dash where there is nothing to check", () => {
    const chains = { name: "PS8", molecules: 1040, beads: { mean: 0.0106, most: 0.0665, count: 1160 }, bonds: { mean: 0.0014, most: 0.0526, count: 5720 }, hands: { count: 8320, wrong: 3 }, doubles: { count: 0, wrong: 0 }, threaded: { rings: 320, molecules: 2 }, closest: 0.1429, flagged: 4 };
    expect(kindCells(chains)).toEqual({ name: "PS8", count: "1,040", beads: "0.011", beadsMost: "most 0.067", bonds: "0.001", bondsMost: "most 0.053", hands: "3 of 8,320", doubles: "\u2013", threaded: "2", closest: "0.143", look: 4, over: { beads: false, bonds: false, hands: true, doubles: false, threaded: true, closest: false } });
    // An ion: one atom, no bond, nothing near
    const ion = { name: "SOD", molecules: 3, beads: { mean: 0, most: 0, count: 3 }, bonds: { mean: 0, most: 0, count: 0 }, hands: { count: 0, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: { rings: 0, molecules: 0 }, closest: null, flagged: 0 };
    expect(kindCells(ion)).toEqual({ name: "SOD", count: "3", beads: "0.000", beadsMost: "most 0.000", bonds: "\u2013", bondsMost: "", hands: "\u2013", doubles: "\u2013", threaded: "0", closest: "\u2013", look: 0, over: { beads: false, bonds: false, hands: false, doubles: false, threaded: false, closest: false } });
    // Squeezed: the beads are 0.167 nm off (limit 0.05), the bonds 0.012 nm (limit 0.01), two atoms 0.075 nm apart (limit 0.1)
    const tight = { ...chains, beads: { mean: 0.167, most: 0.488, count: 174 }, bonds: { mean: 0.012, most: 0.057, count: 858 }, hands: { count: 48, wrong: 0 }, doubles: { count: 2, wrong: 1 }, threaded: { rings: 48, molecules: 0 }, closest: 0.075 };
    expect(kindCells(tight).over).toEqual({ beads: true, bonds: true, hands: false, doubles: true, threaded: false, closest: true });
  });

  it("lists a file under the beads or under the atoms by what was read in it, wherever it was put", () => {
    const beads = { kind: "beads", says: "1,160 beads" } as const;
    const molecule = { kind: "molecule", says: "PS8" } as const;
    const unread = { kind: "unused", says: "being read" } as const;
    const trouble = { kind: "trouble", says: "no atoms in it" } as const;
    // what was read decides
    expect([slotOf(beads, undefined), slotOf(beads, "aa"), slotOf(molecule, undefined), slotOf(molecule, "cg")]).toEqual(["cg", "cg", "aa", "aa"]);
    // what was read as nothing stays where it was put, and under the atoms when nobody said where
    expect([slotOf(unread, "cg"), slotOf(unread, "aa"), slotOf(unread, undefined), slotOf(trouble, "cg")]).toEqual(["cg", "aa", "aa", "cg"]);
    // a file is "moved" only when it was put in one place and read as the other
    expect([wasMoved(molecule, "cg"), wasMoved(beads, "aa")]).toEqual([true, true]);
    expect([wasMoved(molecule, "aa"), wasMoved(beads, "cg"), wasMoved(molecule, undefined), wasMoved(unread, "cg"), wasMoved(trouble, "cg")]).toEqual([false, false, false, false, false]);
  });
});
