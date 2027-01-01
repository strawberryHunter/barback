import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILE, pickGroups, text, walk } from "./walk";

describe("validation/walk.json", () => {
  const now = walk();

  it("is what the engine gives now (run `npx vite-node scripts/walk.ts -- write` after changing it)", () => {
    expect(readFileSync(FILE, "utf8")).toBe(text(now));
  });

  it("tells one story: the beads are those of the best way, and every heavy atom is in one of them", () => {
    expect(now.matches).toBe(0);
    expect(now.beads.map((b) => b.atoms)).toEqual(now.cuts[0].beads.map((b) => b.atoms));
    expect(new Set(now.beads.flatMap((b) => b.atoms)).size).toBe(now.chem.atoms.length);
    for (let i = 1; i < now.cuts.length; i++) expect(now.cuts[i].probability).toBeLessThanOrEqual(now.cuts[i - 1].probability);
    expect(now.groups).toBeGreaterThan(now.someGroups.length);
  });

  it("gives for every type the mean of the network and the trees, and the first is the type of the bead", () => {
    for (const b of now.beads) {
      expect(b.votes[0].type).toBe(b.type);
      for (const v of b.votes) expect(v.mean).toBeCloseTo((v.network + v.trees) / 2, 3);
    }
  });
});

describe("pickGroups", () => {
  const bead = (...atoms: number[]) => ({ atoms }) as never;

  it("takes beads of the best way, what each rival has of its own, and the largest group nobody uses", () => {
    const maps = [{ beads: [bead(0, 1), bead(2, 3), bead(4)] }, { beads: [bead(0, 1), bead(2), bead(3, 4)] }, { beads: [bead(0, 1), bead(2), bead(3), bead(4)] }];
    const all = [[0], [0, 1], [2, 3], [1, 2, 3], [0, 1, 2, 3]].map((atoms) => ({ atoms }));
    expect(pickGroups(maps, all)).toEqual([[0, 1], [2, 3], [4], [2], [3], [0, 1, 2, 3]]);
  });
});
