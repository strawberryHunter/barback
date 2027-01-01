import { describe, expect, it } from "vitest";
import { autoMap, createEngine, rankedMaps } from "./automap";
import { library } from "./library";
import { sameMapping } from "./compare";
import { mappingProblem, solveScored } from "./mapping";
import { perceive, type Chem } from "./perceive";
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

describe("the order of the atoms", () => {
  /** The same molecule with its atoms numbered backwards, and the map from the new numbers to the old ones. */
  const backwards = (chem: Chem) => {
    const order = chem.atoms.map((_, i) => chem.atoms.length - 1 - i);
    const place = new Map(order.map((a, i) => [a, i]));
    const turned = perceive({
      atoms: order.map((a) => ({ el: chem.atoms[a].el, nH: chem.atoms[a].nH, q: chem.q[a] })),
      bonds: chem.bonds.map(([a, b]) => [place.get(a)!, place.get(b)!] as [number, number]),
    });
    return { turned, back: (a: number) => order[a] };
  };

  it("does not change the model: the same beads up to symmetry, and the same types", () => {
    // some of every kind, and the nitro groups and the protonated histidine whose answer used to depend on the order
    const once = ["GHIPG", "2NITL", "NIBZ", "2NIMX", "4NIAN", "DRBF"];
    const some = library().filter((m, i) => i % 17 === 0 || once.includes(m.id));
    expect(some.filter((m) => once.includes(m.id)).map((m) => m.id).sort()).toEqual([...once].sort());
    for (const m of some) {
      const { turned, back } = backwards(m.chem);
      const one = autoMap(m.chem, engine, { predict: true });
      const two = autoMap(turned, engine, { predict: true });
      const tiles = (beads: { atoms: number[]; shared: number[] }[], at: (a: number) => number) =>
        beads.filter((b) => b.atoms.length).map((b) => ({ atoms: b.atoms.map(at).sort((x, y) => x - y), shared: b.shared.map(at).sort((x, y) => x - y) }));
      expect(sameMapping(m.chem, tiles(one.beads, (a) => a), tiles(two.beads, back)), m.id).toBe(true);
      expect(two.beads.filter((b) => b.atoms.length).map((b) => b.type).sort(), m.id).toEqual(one.beads.filter((b) => b.atoms.length).map((b) => b.type).sort());
      expect(two.coverProbability, m.id).toBeCloseTo(one.coverProbability, 9);
    }
  });
});
