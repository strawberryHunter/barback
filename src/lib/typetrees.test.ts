import { describe, expect, it } from "vitest";
import treesFile from "../data/typetrees.json";
import reference from "./__fixtures__/typetrees.json";
import { autoMap, createEngine, typeTile } from "./automap";
import { library } from "./library";
import { publishedTiles } from "./mapping";
import { ATOM_FEATURES, beadGraph, type BeadGraph } from "./typenet";
import { beadCounts, readTypeTrees, treeTypes, type TypeTreesFile } from "./typetrees";

const file = treesFile as unknown as TypeTreesFile;
const trees = readTypeTrees(file);
const phenol = library().find((m) => m.id === "PHEN")!;

describe("the trees that name bead types", () => {
  it("give the answers of the training program", () => {
    expect(reference.length).toBeGreaterThan(20);
    for (const { graph, best } of reference) {
      const p = treeTypes(trees, graph as unknown as BeadGraph);
      expect(p.reduce((t, x) => t + x, 0)).toBeCloseTo(1, 9);
      for (const [type, expected] of best as [string, number][]) expect(p[trees.types.indexOf(type)]).toBeCloseTo(expected, 3);
    }
  });

  it("count a shared atom half in the bead and the atoms of each shell apart", () => {
    const n = ATOM_FEATURES.length;
    const C = ATOM_FEATURES.indexOf("C");
    const away = (k: number) => (ATOM_FEATURES as readonly string[]).indexOf(`${k} bonds away`);
    const graph: BeadGraph = { atoms: [[C], [C], [C, away(1)], [C, away(2)], [C, away(2)]], weight: [1, 0.5, 0, 0, 0], bonds: [], extra: [0.5, 0, 1, 0] };
    const row = beadCounts(graph, [1, 2]);
    expect(row).toHaveLength(4 * n + 4);
    expect([row[C], row[n + C], row[2 * n + C], row[3 * n + C]]).toEqual([1.5, 2, 1, 2]);
    expect([...row.slice(4 * n)]).toEqual([0.5, 0, 1, 0]);
  });

  it("name only charged types for a charged bead and none for a neutral one", () => {
    const m = library().find((x) => x.id === "LTHR")!;
    const [tile] = publishedTiles(m);
    const sum = (charge: number, charged: boolean) => treeTypes(trees, beadGraph(m.chem, tile, charge)).reduce((t, p, i) => (trees.charged[i] === charged ? t + p : t), 0);
    expect(sum(-1, true)).toBeCloseTo(1, 9);
    expect(sum(0, false)).toBeCloseTo(1, 9);
  });

  it("refuse a file that was trained on other features, or that is damaged", () => {
    expect(() => readTypeTrees({ ...file, atomFeatures: ["C"] })).toThrow(/other atom features/);
    const [first, ...rest] = file.trees;
    // cut short, with three leaves before its beginning, and empty
    for (const damaged of [first.slice(0, 40), btoa("\xfe\x00".repeat(3)) + first, ""]) expect(() => readTypeTrees({ ...file, trees: [damaged, ...rest] })).toThrow(/damaged/);
  });
});

describe("the type of a bead", () => {
  const engine = createEngine(library());
  const tile = publishedTiles(phenol)[0];

  it("is the best of the mean of the network and the trees; the similar beads are told as evidence", () => {
    const votes = typeTile(phenol.chem, tile, 0, engine);
    expect(votes.reduce((t, v) => t + v.part, 0)).toBeCloseTo(1, 9);
    for (const v of votes) expect(v.part).toBeCloseTo((v.byNetwork! + v.byTrees!) / 2, 12);
    votes.slice(1).forEach((v, k) => expect(v.part).toBeLessThanOrEqual(votes[k].part));
    expect(votes.every((v) => v.votesCount === false)).toBe(true);
    expect(votes.some((v) => v.bySimilar! > 0 && v.beads.length > 0)).toBe(true);
    expect(autoMap(phenol.chem, engine, { predict: true }).beads.every((b) => b.votes[0].type === b.type)).toBe(true);
  });

  it("is that of the similar beads when one of the two models is not there", () => {
    for (const without of [{ net: null }, { trees: null }]) {
      const votes = typeTile(phenol.chem, tile, 0, { ...engine, ...without });
      expect(votes[0].byNetwork).toBeUndefined();
      expect(votes[0].byTrees).toBeUndefined();
      expect(votes.reduce((t, v) => t + v.part, 0)).toBeCloseTo(1, 9);
    }
  });
});
