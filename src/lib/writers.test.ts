import { describe, expect, it } from "vitest";
import { beadPositions } from "./geometry";
import { perceive } from "./perceive";
import { beadName, dihedral, frameBeads, orderAround, outOfPlane, ringSystems, virtualSite3, widestTriangle, writeGro, writeItp, writeMap, writeNdx, type Bead, type WriteInput } from "./writers";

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

  it("holds a folded four-bead ring frame by five constraints and an improper at the mapped angle, not by six constraints", () => {
    const chem = perceive({
      atoms: Array.from({ length: 8 }, () => ({ el: "C", nH: 1 })),
      bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [0, 7]],
    });
    const beads: Bead[] = [0, 2, 4, 6].map((a) => ({ atoms: [a, a + 1], shared: [], type: "TC5", charge: 0 }));
    // the fourth bead 1 A out of the plane of the other three
    const positions: [number, number, number][] = [[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 1]];
    const { text, notes } = writeItp({ name: "RING", chem, beads, hydrogens: chem.atoms.map(() => []) }, positions);
    const lines = (section: string) => text.split(`[ ${section} ]`)[1].split("[")[0].trim().split("\n").filter((l) => !l.startsWith(";"));
    expect(lines("constraints")).toHaveLength(5);
    const improper = lines("dihedrals");
    expect(improper).toHaveLength(1);
    const [i, j, k, l, funct, angle, force] = improper[0].trim().split(/\s+/).map(Number);
    expect([funct, force]).toEqual([2, 100]);
    // the angle written is the one the four beads have, in the order they are written
    expect(angle).toBeCloseTo(dihedral(positions[i - 1], positions[j - 1], positions[k - 1], positions[l - 1]), 1);
    expect(Math.abs(angle)).toBeGreaterThan(5);
    expect(text).toContain("keeps the fold of ring 1");
    expect(notes.join(" ")).toMatch(/five constraints and an improper dihedral at the mapped angle/);
  });

  it("measures a dihedral angle with the sign GROMACS gives it", () => {
    // i and l on the same side of j-k, in one plane: 0; on opposite sides: 180
    expect(dihedral([1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0])).toBeCloseTo(0, 9);
    expect(Math.abs(dihedral([1, 1, 0], [1, 0, 0], [0, 0, 0], [0, -1, 0]))).toBeCloseTo(180, 9);
    // l turned a quarter out of the plane, one way and the other
    expect(dihedral([1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1])).toBeCloseTo(-90, 9);
    expect(dihedral([1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 0, -1])).toBeCloseTo(90, 9);
    expect(() => dihedral([0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 1, 0])).toThrow(/in a line/);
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

  it("keeps two rings joined by a single bond as two systems", () => {
    // bithiophene-like: two five-rings, one bond between them; the published model turns one against the other
    const chem = perceive({
      atoms: Array.from({ length: 10 }, (_, i) => ({ el: i === 0 || i === 5 ? "S" : "C", nH: i === 0 || i === 5 ? 0 : 1 })),
      bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [5, 6], [6, 7], [7, 8], [8, 9], [5, 9], [4, 9]],
    });
    expect(chem.ring.filter((r) => r > 0)).toHaveLength(10);
    // the first ring is listed backwards, so a ring bond joins a later bead to an earlier one
    const beads: Bead[] = [
      { atoms: [4], shared: [] }, { atoms: [2, 3], shared: [] }, { atoms: [0, 1], shared: [] },
      { atoms: [5, 6], shared: [] }, { atoms: [7, 8], shared: [] }, { atoms: [9], shared: [] },
    ].map((b) => ({ ...b, type: "TC5", charge: 0 }));
    expect(ringSystems(chem, beads)).toEqual([[0, 1, 2], [3, 4, 5]]);
  });

  it("gives a bead that holds atoms of two ring systems to one of them", () => {
    // two five-rings joined by a bond; the middle bead has one atom of the first and two of the second
    const chem = perceive({
      atoms: Array.from({ length: 10 }, () => ({ el: "C", nH: 1 })),
      bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [5, 6], [6, 7], [7, 8], [8, 9], [5, 9], [4, 5]],
    });
    const bead = (atoms: number[]): Bead => ({ atoms, shared: [], type: "TC5", charge: 0 });
    expect(ringSystems(chem, [bead([0, 1]), bead([2, 3]), bead([4, 5, 6]), bead([7]), bead([8, 9])])).toEqual([[0, 1], [2, 3, 4]]);
    // as much of either: the system with fewer beads of its own gets it, so that both can hold themselves
    expect(ringSystems(chem, [bead([0, 1]), bead([2, 3]), bead([4, 5]), bead([6, 7]), bead([8]), bead([9])])).toEqual([[0, 1, 2], [3, 4, 5]]);
  });

  it("builds a virtual site where the published topology has one, and says which bead it is", () => {
    // two rings with a side in common, five beads; the published model carries the mass on four of them
    const chem = perceive({
      atoms: Array.from({ length: 10 }, (_, i) => ({ el: "C", nH: i === 4 || i === 9 ? 0 : 1 })),
      bonds: [...Array.from({ length: 10 }, (_, i) => [Math.min(i, (i + 1) % 10), Math.max(i, (i + 1) % 10)] as [number, number]), [4, 9]],
    });
    const positions: [number, number, number][] = [[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0], [1.2, 1.4, 0]];
    const beads = (marked: number | null): Bead[] => [0, 1, 2, 3, 4].map((k) => ({ atoms: [2 * k, 2 * k + 1], shared: [], type: "TC5", charge: 0, site: k === marked }));
    const write = (marked: number | null) => writeItp({ name: "RING", chem, beads: beads(marked), hydrogens: chem.atoms.map(() => []) }, positions);
    expect(write(4).sites).toEqual([{ bead: 4, from: expect.any(Array), kind: "plane" }]);
    // a corner marked by the published model is the one that gets no mass
    const corner = write(2);
    expect(corner.sites.map((s) => s.bead)).toEqual([2]);
    expect(corner.sites[0].from).not.toContain(2);
    expect(corner.text.split("[ virtual_sites3 ]")[1].trim().split("\n").find((l) => /^\s*\d/.test(l))).toMatch(/^\s*3\s/);
    // a site off the plane of its three beads is built with the third number
    positions[4] = [1.2, 1.4, 1.5];
    expect(write(4).sites[0].kind).toBe("out");
  });

  it("bonds a bead outside the ring to the virtual site it hangs on, as the published models do", () => {
    // naphthalene with a methyl group on an atom of the bead that is a site; without the bond the methyl bead is loose
    const chem = perceive({
      atoms: [...Array.from({ length: 10 }, (_, i) => ({ el: "C", nH: i === 4 || i === 9 || i === 8 ? 0 : 1 })), { el: "C", nH: 3 }],
      bonds: [...Array.from({ length: 10 }, (_, i) => [Math.min(i, (i + 1) % 10), Math.max(i, (i + 1) % 10)] as [number, number]), [4, 9], [8, 10]],
    });
    const beads: Bead[] = [0, 1, 2, 3, 4].map((k) => ({ atoms: [2 * k, 2 * k + 1], shared: [], type: "TC5", charge: 0, site: k === 4 }));
    beads.push({ atoms: [10], shared: [], type: "TC3", charge: 0 });
    const positions: [number, number, number][] = [[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0], [1.2, 1.4, 0], [1.2, 1.4, 3]];
    const { text, sites, notes } = writeItp({ name: "MNAPH", chem, beads, hydrogens: chem.atoms.map(() => []) }, positions);
    expect(sites.map((s) => s.bead)).toEqual([4]);
    const rows = (section: string) => text.split(`[ ${section} ]`)[1].split("[")[0].trim().split("\n").filter((l) => !l.startsWith(";")).map((l) => l.trim().split(/\s+/));
    expect(rows("bonds").map((r) => r.slice(0, 4))).toEqual([["5", "6", "1", "0.300"]]);
    // inside the ring the site is built from its frame: no bond and no constraint names it
    expect(rows("constraints").some((r) => r[0] === "5" || r[1] === "5")).toBe(false);
    expect(notes.some((n) => n.includes("nothing holds"))).toBe(false);
  });

  it("writes one exclusion line per bead of a system, as GROMACS reads them", () => {
    // four beads in a ring system: the first bead of a line is excluded from the rest, so three lines are needed
    const chem = perceive({
      atoms: Array.from({ length: 8 }, () => ({ el: "C", nH: 1 })),
      bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [0, 7]],
    });
    const beads: Bead[] = [0, 2, 4, 6].map((a) => ({ atoms: [a, a + 1], shared: [], type: "TC5", charge: 0 }));
    const positions: [number, number, number][] = [[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0]];
    const { text } = writeItp({ name: "RING", chem, beads, hydrogens: chem.atoms.map(() => []) }, positions);
    const lines = text.split("[ exclusions ]")[1].trim().split("\n").filter((l) => !l.startsWith(";"));
    expect(lines).toEqual(["1 2 3 4", "2 3 4", "3 4"]);
  });

  it("writes a bead without atoms as a virtual site at the centre of the beads it marks", () => {
    const { input, positions } = toluene();
    const beads: Bead[] = [...input.beads, { atoms: [], shared: [], centreOf: [0, 1, 2], type: "TC4", charge: 0 }];
    const all = [...positions, [0, 0, 0] as [number, number, number]];
    const { text, notes } = writeItp({ ...input, beads }, all);
    expect(text).toContain("[ virtual_sitesn ]");
    expect(text.split("[ virtual_sitesn ]")[1].trim().split("\n")[1].trim()).toBe("5   1      1    2    3");
    expect(text.split("\n").find((l) => l.trim().startsWith("5  TC4"))).toMatch(/\s0\.0\s*$/); // no mass of its own
    expect(text.split("[ exclusions ]")[1]).toContain("5 1 2 3");
    expect(notes.some((n) => n.includes("placed by hand"))).toBe(false);
    // a bead that marks nothing cannot be placed, and the note says so
    const lost = writeItp({ ...input, beads: [...input.beads, { atoms: [], shared: [], type: "TC4", charge: 0 }] }, all);
    expect(lost.notes.some((n) => n.includes("placed by hand"))).toBe(true);
  });

  it("says when nothing holds a bead in place", () => {
    const { input, positions } = toluene();
    expect(writeItp(input, positions).notes.some((n) => n.includes("nothing holds"))).toBe(false);
    // atom 0 joins the methyl bead to the ring; some published mappings leave an atom in no bead, and then
    // the bead on the far side of it has no partner at all
    const cut: Bead[] = input.beads.map((b, k) => (k === 0 ? { ...b, atoms: [1] } : b));
    const { notes } = writeItp({ ...input, beads: cut }, positions);
    expect(notes.filter((n) => n.includes("nothing holds"))).toEqual(["nothing holds C4 in place: it is in no bond, no constraint and no virtual site"]);
  });

  it("writes a .gro in nanometre", () => {
    const { input, positions } = toluene();
    const gro = writeGro(input, positions);
    const line = gro.split("\n")[2];
    expect(line.slice(5, 10)).toBe("TOL  ");
    expect(Number(line.slice(20, 28))).toBeCloseTo(positions[0][0] / 10, 3);
  });
});
