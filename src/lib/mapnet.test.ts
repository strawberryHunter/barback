import { describe, expect, it } from "vitest";
import netFile from "../data/mapnet.json";
import reference from "./__fixtures__/mapnet.json";
import { createEngine } from "./automap";
import { library } from "./library";
import { aroundTile, ATOM_INPUTS, moleculeGraph, readMapNet, tileScores, type MapNetFile } from "./mapnet";
import { mappingProblem } from "./mapping";
import { perceive } from "./perceive";
import { tileId } from "./tiles";

const file = netFile as unknown as MapNetFile;
const net = readMapNet(file);
const { counts } = createEngine(library());
const pick = (key: string) => library().find((m) => `${m.src}:${m.id}` === key)!.chem;

describe("the network that scores tiles", () => {
  it("gives the scores of the training program", () => {
    expect(reference.length).toBeGreaterThan(10);
    let compared = 0;
    for (const { id, scores } of reference as unknown as { id: string; scores: [number[], number[], number][] }[]) {
      const problem = mappingProblem(pick(id), counts);
      const mine = tileScores(net, problem);
      const at = new Map(problem.tiles.map((t, i) => [tileId(t), i]));
      for (const [atoms, shared, expected] of scores) {
        const i = at.get(tileId({ atoms, shared }));
        expect(i, `${id} ${atoms.join()}/${shared.join()}`).toBeDefined();
        expect(mine[i!], `${id} ${atoms.join()}/${shared.join()}`).toBeCloseTo(expected, 3);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(100);
  });

  it("does not depend on the order of the atoms", () => {
    // nitro groups, a charged imidazole and reduced flavins are drawn with their charge on one of two equal atoms
    const drawn = ["sm:2NIMX", "sm:2NITL", "sm:4NIAN", "sm:NIBZ", "met:DFAD", "met:DFMN", "met:DRBF", "aa:GHIPG"];
    const some = library().map((m) => `${m.src}:${m.id}`).filter((key, i) => !drawn.includes(key) && i % 9 === 0);
    for (const key of ["met:CIT", "met:ATP", ...some]) {
      const chem = pick(key);
      const n = chem.atoms.length;
      const back = (i: number) => n - 1 - i;
      const turned = perceive({ atoms: [...chem.atoms].reverse(), bonds: chem.bonds.map(([i, j]) => [back(i), back(j)]) });
      const [p, q] = [mappingProblem(chem, counts), mappingProblem(turned, counts)];
      const [a, b] = [tileScores(net, p), tileScores(net, q)];
      const at = new Map(q.tiles.map((t, i) => [tileId(t), i]));
      const sorted = (x: number[]) => x.map(back).sort((u, v) => u - v);
      expect(q.tiles.length, key).toBe(p.tiles.length);
      p.tiles.forEach((t, i) => expect(b[at.get(tileId({ atoms: sorted(t.atoms), shared: sorted(t.shared) }))!], `${key} ${tileId(t)}`).toBeCloseTo(a[i], 9));
    }
  });

  it("sees the two oxygens of a carboxylate as equal, and both hold on to the charge", () => {
    const chem = perceive({ atoms: [{ el: "C", nH: 3 }, { el: "C", nH: 0 }, { el: "O", nH: 0 }, { el: "O", nH: 0 }], bonds: [[0, 1], [1, 2], [1, 3]] });
    const { atoms, bonds } = moleculeGraph(chem);
    expect(atoms[2]).toEqual(atoms[3]);
    expect(atoms[2].map((i) => ATOM_INPUTS[i])).toContain("shares a negative charge");
    expect(bonds[1][2]).toEqual(bonds[2][2]);
    expect(atoms[0].map((i) => ATOM_INPUTS[i])).toEqual(["C", "3 hydrogens", "1 neighbours", "0 double bonds", "in no ring"]);
  });

  it("takes what is next to a tile from the atoms that are the tile's alone", () => {
    const chem = pick("sm:BENZ");
    const next = (i: number, not: number) => chem.nbr[i].find((j) => j !== not)!;
    const [a, b] = [0, chem.nbr[0][0]];
    expect(aroundTile(chem, { atoms: [a, b].sort((x, y) => x - y), shared: [] }).sort()).toEqual([next(a, b), next(b, a)].sort());
    expect(aroundTile(chem, { atoms: [a, b].sort((x, y) => x - y), shared: [b] })).toEqual([next(a, b)]);
  });

  it("refuses a file that was trained on other inputs, or that is damaged", () => {
    expect(() => readMapNet({ ...file, atomInputs: ["C"] })).toThrow(/other inputs/);
    const [first, ...rest] = file.networks;
    expect(() => readMapNet({ ...file, networks: [{ ...first, lin: { ...first.lin, bytes: first.lin.bytes.slice(4) } }, ...rest] })).toThrow(/lin/);
    const { lin: _, ...missing } = first;
    expect(() => tileScores(readMapNet({ ...file, networks: [missing] }), mappingProblem(pick("sm:BENZ"), counts))).toThrow(/no weights "lin"/);
  });
});
