import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Overview } from "./backmap/job";
import { BACK_ACCEPT, BACK_EXAMPLES, counted, headOf, meantForBack, roleOf, withFiles } from "./backpage";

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
