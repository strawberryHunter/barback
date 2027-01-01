import { describe, expect, it } from "vitest";
import { autoMap, createEngine, rankedMaps } from "./automap";
import { library } from "./library";
import { mappingProblem, solveScored } from "./mapping";
import { tileScores } from "./mapnet";

const engine = createEngine(library());
const pick = (id: string) => library().find((m) => m.id === id)!.chem;
const cut = (beads: { atoms: number[] }[]) => beads.filter((b) => b.atoms.length).map((b) => b.atoms.join("-")).sort().join(" ");

describe("rankedMaps", () => {
  it("puts the mapping autoMap proposes first, with the same beads and types", () => {
    for (const id of ["ENAPH", "CAFF", "2NITL", "LTHR", "ATP"]) {
      const chem = pick(id);
      const one = autoMap(chem, engine, { predict: true });
      const { maps, covers } = rankedMaps(chem, engine);
      expect(covers / one.covers, id).toBeCloseTo(1, 9);
      // equally good mappings that are mirror images may come in either order: compare how good, then how many
      expect(maps[0].probability, id).toBeGreaterThanOrEqual(one.coverProbability - 1e-12);
      expect(maps[0].beads.map((b) => b.type).sort(), id).toEqual(one.beads.map((b) => b.type).sort());
    }
  });

  it("counts mappings that symmetry exchanges as one: benzene is cut into three pairs in two ways", () => {
    const chem = pick("BENZ");
    const problem = mappingProblem(chem, engine.counts);
    const { coverProbability } = solveScored(problem, tileScores(engine.mapnet!, problem));
    const { maps } = rankedMaps(chem, engine);
    expect(maps[0].beads.map((b) => b.atoms.length)).toEqual([2, 2, 2]);
    expect(maps[0].probability).toBeCloseTo(coverProbability, 9);
    expect(maps[0].probability).toBeGreaterThan(0.5); // either way alone has half of it at most
  });

  it("lists different mappings only, best first, and their probabilities stay below one", () => {
    for (const m of library().filter((_, i) => i % 23 === 0)) {
      const { maps } = rankedMaps(m.chem, engine, 6);
      expect(new Set(maps.map((x) => cut(x.beads))).size, m.id).toBe(maps.length);
      expect(maps.length, m.id).toBeGreaterThan(0);
      for (let i = 1; i < maps.length; i++) expect(maps[i - 1].probability, m.id).toBeGreaterThanOrEqual(maps[i].probability);
      expect(maps.reduce((t, x) => t + x.probability, 0), m.id).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
});
