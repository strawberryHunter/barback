import { describe, expect, it } from "vitest";
import { MAX_OPEN, refusedOf, refusedOne } from "./opening";

describe("refusedOne", () => {
  it("names the file, the reason and what can be read", () => {
    const text = refusedOne({ name: "a.pdb", why: "the PDB file holds no ATOM or HETATM line" });
    expect(text).toMatch(/^a\.pdb was not opened: the PDB file holds no ATOM or HETATM line\. Barback reads PDB/);
  });
});

describe("refusedOf", () => {
  const bad = (name: string) => ({ name, why: "no atoms." });

  it("says nothing when every file was opened", () => {
    expect(refusedOf(10, [])).toBeNull();
    expect(refusedOf(MAX_OPEN, [])).toBeNull();
  });

  it("names every file of a batch that was not opened, with its reason", () => {
    const text = refusedOf(10, [bad("x.gro"), bad("y.pdb")]);
    expect(text).toContain("2 of 10 files were not opened.");
    expect(text).toContain("x.gro: no atoms. y.pdb: no atoms.");
  });

  it("speaks of one file as of one, and tells how many were too many", () => {
    expect(refusedOf(1, [bad("x.gro")])).toBe(refusedOne(bad("x.gro")));
    expect(refusedOf(MAX_OPEN + 3, [])).toBe(`${MAX_OPEN} files can be open at a time: the last 3 of ${MAX_OPEN + 3} were not read.`);
  });
});
