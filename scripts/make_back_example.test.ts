import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { finish, look, settle } from "../src/lib/backmap/job";
import { checkLines } from "../src/lib/backmap/summary";
import { DRUG_BOX, DRUG_FOLDER, drugInWater, exampleFiles, FOLDER, inWater, MIX_BOX, MIX_FOLDER, mixInWater, nearest, turn } from "./make_back_example";

describe("the examples of the way back", () => {
  it("turns without stretching: the matrix of a turn keeps lengths and hands", () => {
    for (const [u, v, w] of [[0, 0, 0], [0.3, 0.7, 0.2], [0.99, 0.5, 0.01]]) {
      const m = turn(u, v, w);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(m[i][0] * m[j][0] + m[i][1] * m[j][1] + m[i][2] * m[j][2]).toBeCloseTo(i === j ? 1 : 0, 12);
      const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      expect(det).toBeCloseTo(1, 12);
    }
  });

  it("measures across the edge of a box that repeats", () => {
    expect(nearest([0.1, 0, 0], [2.9, 0, 0], 3)).toBeCloseTo(0.2, 12);
    expect(nearest([1, 1, 1], [1.3, 1.4, 1], 3)).toBeCloseTo(0.5, 12);
  });

  it("are the files the page offers: run `npx vite-node scripts/make_back_example.ts -- write` when this fails", () => {
    for (const [folder, files] of [[FOLDER, exampleFiles()], [DRUG_FOLDER, drugInWater()], [MIX_FOLDER, mixInWater()]] as const)
      for (const { name, text } of files) expect(readFileSync(new URL(name, folder), "utf8"), name).toBe(text);
  }, 60_000);

  it("gives every bead of the melt its atoms", () => {
    const { overview, ready } = look(exampleFiles(), "charmm");
    expect(overview.rows.map(({ name, molecules, atoms }) => [name, molecules, atoms])).toEqual([["PS8", 40, 136]]);
    expect([overview.known, overview.left, overview.atoms, overview.troubles.length]).toEqual([1160, 0, 5440, 0]);
    expect(ready).not.toBeNull();
  });

  it("puts ibuprofen and its water back: what Barback mapped, Barback takes back", () => {
    const files = drugInWater();
    const { overview, ready } = look(files, "charmm");
    const water = overview.rows.find(({ isBuiltIn }) => isBuiltIn)!;
    const drug = overview.rows.find(({ isBuiltIn }) => !isBuiltIn)!;
    expect([drug.molecules, drug.atoms]).toEqual([DRUG_BOX.drugs, 33]);
    // four molecules of water for every bead, three atoms each
    expect(water.atoms).toBe(3);
    expect(water.molecules % 4).toBe(0);
    expect(water.molecules / 4).toBeGreaterThan(200);
    expect([overview.left, overview.unknown.length, overview.troubles.length]).toEqual([0, 0, 0]);
    expect(overview.atoms).toBe(DRUG_BOX.drugs * 33 + 3 * water.molecules);
    const built = finish(ready!, settle(ready!, 1), "charmm", 300);
    expect(built.atoms).toBe(overview.atoms);
    console.log(`ibuprofen in water: ${overview.known} beads -> ${built.atoms} atoms; ${checkLines(built.report).map(({ what, found, ok }) => `${ok ? "ok" : "LOOK"} ${what}: ${found}`).join(" | ")}`);
    expect(checkLines(built.report).filter(({ ok }) => !ok)).toEqual([]);
  }, 120_000);

  it("puts two kinds of molecule in one box of water, and both come back", () => {
    const text = (name: string) => readFileSync(new URL(`../public/example/${name}`, import.meta.url), "utf8");
    const files = inWater(
      [
        { name: "ibuprofen.pdb", text: text("ibuprofen.pdb"), count: 6 },
        { name: "caffeine.pdb", text: text("caffeine.pdb"), count: 5 },
      ],
      "mix.gro",
      { ...DRUG_BOX, lattice: 8 },
    );
    expect(files.map(({ name }) => name)).toEqual(["mix.gro", "ibuprofen.pdb", "ibuprofen.map", "caffeine.pdb", "caffeine.map"]);
    const { overview, ready } = look(files, "charmm");
    const solutes = overview.rows.filter(({ isBuiltIn }) => !isBuiltIn);
    expect(solutes.map(({ molecules }) => molecules)).toEqual([6, 5]);
    expect([overview.left, overview.unknown.length, overview.troubles.length]).toEqual([0, 0, 0]);
    const built = finish(ready!, settle(ready!, 1), "charmm", 300);
    expect(built.atoms).toBe(overview.atoms);
    console.log(`two kinds in water: ${solutes.map(({ name, molecules, atoms }) => `${molecules} x ${name} (${atoms} atoms)`).join(", ")}; ${overview.known} beads -> ${built.atoms} atoms; ${checkLines(built.report).map(({ what, found, ok }) => `${ok ? "ok" : "LOOK"} ${what}: ${found}`).join(" | ")}`);
    expect(checkLines(built.report).filter(({ ok }) => !ok)).toEqual([]);
    // two molecules that are called the same as beads cannot share a box
    expect(() => inWater([{ name: "ibuprofen.pdb", text: text("ibuprofen.pdb"), count: 1 }, { name: "ibuprofen.pdb", text: text("ibuprofen.pdb"), count: 1 }], "twice.gro")).toThrow(/tell them apart/);
  }, 120_000);

  it("puts the mixed example back: ibuprofen and caffeine, each from its own structure and map", () => {
    const { overview, ready } = look(mixInWater(), "charmm");
    const solutes = overview.rows.filter(({ isBuiltIn }) => !isBuiltIn);
    expect(solutes.map(({ name, molecules, atoms }) => [name, molecules, atoms])).toEqual([["IBP", MIX_BOX.ibuprofen, 33], ["CAF", MIX_BOX.caffeine, 24]]);
    expect([overview.known, overview.left, overview.atoms, overview.troubles.length]).toEqual([469, 0, 4836, 0]);
    const built = finish(ready!, settle(ready!, 1), "charmm", 300);
    expect(built.atoms).toBe(4836);
    expect(checkLines(built.report).filter(({ ok }) => !ok)).toEqual([]);
  }, 120_000);
});
