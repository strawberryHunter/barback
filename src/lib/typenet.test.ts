import { describe, expect, it } from "vitest";
import netFile from "../data/typenet.json";
import reference from "./__fixtures__/typenet.json";
import { autoMap, createEngine, typeTile } from "./automap";
import { library } from "./library";
import { publishedTiles } from "./mapping";
import { ATOM_FEATURES, beadGraph, netTypes, readTypeNet, type BeadGraph, type TypeNetFile } from "./typenet";

const file = netFile as unknown as TypeNetFile;
const net = readTypeNet(file);

describe("the network that names bead types", () => {
  it("gives the answers of the training program", () => {
    expect(reference.length).toBeGreaterThan(20);
    for (const { graph, best } of reference) {
      const p = netTypes(net, graph as unknown as BeadGraph);
      expect(p.reduce((t, x) => t + x, 0)).toBeCloseTo(1, 9);
      for (const [type, expected] of best as [string, number][]) expect(p[net.types.indexOf(type)]).toBeCloseTo(expected, 3);
    }
  });

  it("sees a bead of phenol as it is: its atoms first, the shared ones half, nothing beyond five bonds", () => {
    const phenol = library().find((m) => m.id === "PHEN")!;
    const tiles = publishedTiles(phenol);
    const oxygen = tiles.findIndex((t) => t.atoms.some((a) => phenol.chem.atoms[a].el === "O"));
    const graph = beadGraph(phenol.chem, tiles[oxygen], 0);
    expect(graph.atoms).toHaveLength(phenol.chem.atoms.length);
    expect(graph.weight.filter((w) => w > 0)).toHaveLength(tiles[oxygen].atoms.length);
    expect(graph.weight.filter((w) => w === 0.5)).toHaveLength(tiles[oxygen].shared.length);
    const names = graph.atoms[tiles[oxygen].atoms.findIndex((a) => phenol.chem.atoms[a].el === "O")].map((i) => ATOM_FEATURES[i]);
    expect(names).toEqual(expect.arrayContaining(["O", "1 hydrogens", "1 neighbours", "in the bead"]));
    expect(names).not.toContain("aromatic");
    // dodecane: a bead at one end does not see the other end
    const dodecane = library().find((m) => m.id === "DOD")!;
    const [first] = publishedTiles(dodecane);
    const far = beadGraph(dodecane.chem, first, 0);
    expect(far.atoms.length).toBeLessThan(dodecane.chem.atoms.length);
    expect(Math.max(...far.bonds.flatMap(([i, j]) => [i, j]))).toBeLessThan(far.atoms.length);
  });

  it("names only charged types for a charged bead and none for a neutral one", () => {
    const m = library().find((x) => x.id === "LTHR")!;
    const [tile] = publishedTiles(m);
    const sum = (charge: number, charged: boolean) => netTypes(net, beadGraph(m.chem, tile, charge)).reduce((t, p, i) => (net.charged[i] === charged ? t + p : t), 0);
    expect(sum(-1, true)).toBeCloseTo(1, 9);
    expect(sum(0, false)).toBeCloseTo(1, 9);
  });

  it("does not depend on the order of the atoms", () => {
    const m = library().find((x) => x.id === "CAFF")!;
    const [tile] = publishedTiles(m);
    const graph = beadGraph(m.chem, tile, 0);
    const n = graph.atoms.length;
    const back = (i: number) => n - 1 - i;
    const turned: BeadGraph = { atoms: [...graph.atoms].reverse(), weight: [...graph.weight].reverse(), bonds: graph.bonds.map(([i, j, kinds]) => [back(i), back(j), kinds]), extra: graph.extra };
    const [a, b] = [netTypes(net, graph), netTypes(net, turned)];
    a.forEach((p, i) => expect(b[i]).toBeCloseTo(p, 9));
  });

  it("refuses a file that was trained on other features, or that is damaged", () => {
    expect(() => readTypeNet({ ...file, atomFeatures: ["C"] })).toThrow(/other atom features/);
    const [first, ...rest] = file.networks;
    expect(() => readTypeNet({ ...file, networks: [{ ...first, in_w: { ...first.in_w, bytes: "AAAA" } }, ...rest] })).toThrow(/3 numbers/);
  });

  it("has half the say about a type, next to the similar beads", () => {
    const engine = createEngine(library());
    const m = library().find((x) => x.id === "PHEN")!;
    const tiles = publishedTiles(m);
    const votes = typeTile(m.chem, tiles[0], 0, engine);
    expect(votes.reduce((t, v) => t + v.part, 0)).toBeCloseTo(1, 9);
    for (const v of votes) expect(v.part).toBeCloseTo((v.bySimilar! + v.byNetwork!) / 2, 12);
    const alone = typeTile(m.chem, tiles[0], 0, { ...engine, net: null });
    expect(alone[0].byNetwork).toBeUndefined();
    expect(alone.reduce((t, v) => t + v.part, 0)).toBeCloseTo(1, 9);
    // and a molecule is mapped with it from end to end
    expect(autoMap(m.chem, engine, { predict: true }).beads.every((b) => b.votes[0].type === b.type)).toBe(true);
  });
});
