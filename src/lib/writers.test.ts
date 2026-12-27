import { describe, expect, it } from "vitest";
import { beadPositions } from "./geometry";
import { perceive } from "./perceive";
import { beadName, frameBeads, orderAround, outOfPlane, ringSystems, virtualSite3, widestTriangle, writeGro, writeItp, writeMap, writeNdx, type Bead, type WriteInput } from "./writers";

/** Benzene with a methyl group: a six-ring of carbons mapped to three beads, plus one carbon outside. */
function toluene() {
  const chem = perceive({
    atoms: [
      { el: "C", nH: 0 }, { el: "C", nH: 1 }, { el: "C", nH: 1 }, { el: "C", nH: 1 }, { el: "C", nH: 1 }, { el: "C", nH: 1 }, { el: "C", nH: 3 },
    ],
    bonds: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 5], [0, 6],
    ],
  });
  const beads: Bead[] = [
    { atoms: [0, 1], shared: [], type: "TC5" },
    { atoms: [2, 3], shared: [], type: "TC5" },
    { atoms: [4, 5], shared: [], type: "TC5" },
    { atoms: [6], shared: [], type: "TC3" },
  ].map((b) => ({ ...b, charge: 0 }));
  const angle = (i: number) => (Math.PI / 3) * i;
  const xyz = [0, 1, 2, 3, 4, 5].map((i) => [1.39 * Math.cos(angle(i)), 1.39 * Math.sin(angle(i)), 0] as [number, number, number]);
  xyz.push([2.9, 0, 0]);
  const input: WriteInput = { name: "TOL", chem, beads, hydrogens: chem.atoms.map(() => []), atomNames: chem.atoms.map((a, i) => `${a.el}${i}`) };
  return { input, positions: beadPositions(beads, xyz, input.hydrogens, []) };
}

describe("writers", () => {
  it("names a ring bead R and a carbon bead C", () => {
    const { input } = toluene();
    expect(input.beads.map((b, k) => beadName(b, k, input.chem))).toEqual(["R1", "R2", "R3", "C4"]);
  });

  it("finds the ring system and its frame", () => {
    const { input, positions } = toluene();
    expect(ringSystems(input.chem, input.beads)).toEqual([[0, 1, 2]]);
    expect(frameBeads([0, 1, 2], positions)).toEqual([0, 1, 2]);
    const square: [number, number, number][] = [
      [0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [1, 1, 0],
    ];
    expect(frameBeads([0, 1, 2, 3, 4], square)).toEqual([0, 1, 2, 3]);
    expect(orderAround([0, 1, 2, 3], square)).toHaveLength(4);
    expect(widestTriangle([0, 1, 2, 3, 4], square).length).toBe(3);
  });

  it("writes index groups that a mapping tool can read", () => {
    const { input } = toluene();
    const ndx = writeNdx(input);
    expect(ndx).toContain("[ R1 ]");
    expect(ndx).toContain("1 2");
    expect(writeMap(input)).toContain("[ martini ]");
    expect(writeMap(input)).toContain("R1 R2 R3 C4");
  });

  it("writes an atom twice when its bead shares another atom, so the weights stay two", () => {
    const { input } = toluene();
    const shared: WriteInput = { ...input, beads: input.beads.map((b, k) => (k === 0 ? { ...b, atoms: [0, 1, 2], shared: [2] } : b)) };
    const first = writeNdx(shared).split("[ R1 ]")[1].split("[")[0].trim();
    expect(first).toBe("1 1 2 2 3");
  });

  it("writes a topology with constraints in the ring and a bond outside it", () => {
    const { input, positions } = toluene();
    const { text } = writeItp(input, positions);
    expect(text).toContain("[ moleculetype ]");
    expect(text.match(/\[ constraints \]/g)).toHaveLength(1);
    expect(text).toMatch(/\[ bonds \][\s\S]*1\s+4\s+1\s+0\.\d+ 17000/);
    expect(text).toContain("[ exclusions ]");
    // three beads in a ring: three constraints, no virtual site
    expect(text).not.toContain("virtual_sites");
    expect(text.split("\n").filter((l) => /^\s+\d+\s+\d+\s+1\s+0\./.test(l))).toHaveLength(4);
  });

  it("makes the beads of a four-bead ring frame rigid and flat", () => {
    const chem = perceive({
      atoms: Array.from({ length: 8 }, () => ({ el: "C", nH: 1 })),
      bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [0, 7]],
    });
    const beads: Bead[] = [0, 2, 4, 6].map((a) => ({ atoms: [a, a + 1], shared: [], type: "TC5", charge: 0 }));
    const positions: [number, number, number][] = [
      [0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0],
    ];
    const { text } = writeItp({ name: "RING", chem, beads, hydrogens: chem.atoms.map(() => []) }, positions);
    const constraints = text.split("[ constraints ]")[1].split("[")[0].trim().split("\n").filter((l) => !l.startsWith(";"));
    expect(constraints).toHaveLength(5); // four sides and one diagonal
    expect(text).toContain("keeps ring 1 flat");
  });

  it("puts a virtual site where the mapping put the bead", () => {
    const p = virtualSite3([1, 1, 0], [0, 0, 0], [2, 0, 0], [0, 2, 0]);
    expect(p.a).toBeCloseTo(0.5, 12);
    expect(p.b).toBeCloseTo(0.5, 12);
    expect(p.planar).toBe(true);
    const out = virtualSite3([1, 1, 1], [0, 0, 0], [2, 0, 0], [0, 2, 0]);
    expect(out.planar).toBe(false);
    expect(out.c * Math.abs(4)).not.toBe(0);
    expect(outOfPlane([1, 1, 1], [0, 0, 0], [2, 0, 0], [0, 2, 0])).toBeCloseTo(1, 12);
    expect(() => virtualSite3([1, 1, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0])).toThrow(/in a line/);
  });

  it("writes a .gro in nanometre", () => {
    const { input, positions } = toluene();
    const gro = writeGro(input, positions);
    const line = gro.split("\n")[2];
    expect(line.slice(5, 10)).toBe("TOL  ");
    expect(Number(line.slice(20, 28))).toBeCloseTo(positions[0][0] / 10, 3);
  });
});
