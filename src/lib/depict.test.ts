import { describe, expect, it } from "vitest";
import { atomLetters, beadShape, bondLines, clash, crossings, depict, drawnDistances, place, placeLabels, thumb } from "./depict";
import type { Point } from "./layout";
import { library } from "./library";
import { perceive } from "./perceive";

const ring = (n: number) => perceive({ atoms: Array.from({ length: n }, () => ({ el: "C", nH: 1 })), bonds: Array.from({ length: n }, (_, i) => [Math.min(i, (i + 1) % n), Math.max(i, (i + 1) % n)] as [number, number]) });
const chain = (atoms: [string, number][]) => perceive({ atoms: atoms.map(([el, nH]) => ({ el, nH })), bonds: atoms.slice(1).map((_, i) => [i, i + 1] as [number, number]) });
const far = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/**
 * By how many degrees the worst angle of the drawing is off: the angles inside a ring against those of the regular
 * polygon, and the two angles between a bond that leaves a ring and the ring bonds beside it against their even share.
 * Only atoms of one ring with one bond out are asked about the bond out.
 */
function offRegular(chem: ReturnType<typeof perceive>, points: readonly Point[]): number {
  const angle = (a: Point, b: Point, c: Point) => {
    const [ux, uy, vx, vy] = [a[0] - b[0], a[1] - b[1], c[0] - b[0], c[1] - b[1]];
    return (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))))) * 180) / Math.PI;
  };
  let worst = 0;
  for (const ring of chem.rings) {
    const m = ring.length;
    const inner = 180 - 360 / m;
    ring.forEach((b, k) => {
      const [a, c] = [ring[(k + m - 1) % m], ring[(k + 1) % m]];
      worst = Math.max(worst, Math.abs(angle(points[a], points[b], points[c]) - inner));
      const out = chem.nbr[b].filter((s) => !ring.includes(s));
      if (out.length === 1 && chem.rings.filter((r) => r.includes(b)).length === 1)
        for (const side of [a, c]) worst = Math.max(worst, Math.abs(angle(points[side], points[b], points[out[0]]) - (180 - inner / 2)));
    });
  }
  return worst;
}

/** A benzene ring with a chain of carbons on some of its atoms: `chains[k]` carbons on ring atom k. */
function benzeneWith(chains: number[]) {
  const atoms = Array.from({ length: 6 }, (_, k) => ({ el: "C", nH: chains[k] ? 0 : 1 }));
  const bonds: [number, number][] = Array.from({ length: 6 }, (_, i) => [Math.min(i, (i + 1) % 6), Math.max(i, (i + 1) % 6)] as [number, number]);
  chains.forEach((length, k) => {
    let last = k;
    for (let c = 0; c < length; c++) {
      atoms.push({ el: "C", nH: c === length - 1 ? 3 : 2 });
      bonds.push([last, atoms.length - 1]);
      last = atoms.length - 1;
    }
  });
  return perceive({ atoms, bonds });
}

describe("place", () => {
  it("keeps a ring regular when it carries substituents, and sends each one straight out of the ring", () => {
    // toluene, the three xylenes, 1,4-diethylbenzene, and a ring with a butyl and a propyl across it, like ibuprofen
    for (const chains of [[1, 0, 0, 0, 0, 0], [1, 1, 0, 0, 0, 0], [1, 0, 1, 0, 0, 0], [1, 0, 0, 1, 0, 0], [2, 0, 0, 2, 0, 0], [4, 0, 0, 3, 0, 0]]) {
      const chem = benzeneWith(chains);
      const points = place(chem);
      expect(offRegular(chem, points), `chains of ${chains.join(" ")} carbons`).toBeLessThan(4);
      for (const [i, j] of chem.bonds) expect(far(points[i], points[j])).toBeCloseTo(1, 1);
    }
  });

  it("draws the rings of the published molecules regular", () => {
    const all = library()
      .filter((m) => m.chem.rings.length)
      .map((m) => ({ id: m.id, src: m.src, off: offRegular(m.chem, place(m.chem)) }));
    // four rings fused in a row, one of five atoms, and two methyls on them cannot all be regular in the plane
    const steroids = all.filter((x) => x.src === "ste");
    expect(steroids).toHaveLength(18);
    expect(Math.max(...steroids.map((x) => x.off))).toBeLessThan(30);
    const off = all.filter((x) => x.src !== "ste");
    expect(off.length).toBeGreaterThan(200);
    const sorted = off.map((x) => x.off).sort((a, b) => a - b);
    expect(sorted[sorted.length >> 1]).toBeLessThan(3);
    // before the drawing was tidied at the end, 120 of them had an angle more than 10 degrees off (median 15); the
    // ones left are nucleotides and cofactors of two and three rings with phosphates, where the tidy drawing runs
    // into itself and a less regular one is kept
    const bad = off.filter((x) => x.off > 10);
    expect(bad.length, bad.map((x) => `${x.id} ${x.off.toFixed(0)}`).join(" ")).toBeLessThanOrEqual(35);
    // none of the small molecules is among them
    expect(bad.filter((x) => library().find((m) => m.id === x.id)!.src === "sm").map((x) => x.id)).toEqual([]);
  });

  it("draws benzene as a regular hexagon", () => {
    const points = place(ring(6));
    const centre: Point = [0, 1].map((c) => points.reduce((t, p) => t + p[c as 0 | 1], 0) / 6) as Point;
    for (let i = 0; i < 6; i++) {
      expect(far(points[i], points[(i + 1) % 6])).toBeCloseTo(1, 1);
      expect(far(points[i], centre)).toBeCloseTo(1, 1);
    }
  });

  it("draws butane in zigzag and an alkyne straight", () => {
    const d = drawnDistances(chain([["C", 3], ["C", 2], ["C", 2], ["C", 3]]));
    expect(d[0][2]).toBeCloseTo(Math.sqrt(3), 9);
    expect(d[0][3]).toBeCloseTo(Math.sqrt(7), 9);
    const but2yne = chain([["C", 3], ["C", 0], ["C", 0], ["C", 3]]);
    expect(Math.max(...but2yne.order)).toBe(3);
    const points = place(but2yne);
    expect(far(points[0], points[3])).toBeCloseTo(3, 1);
  });

  it("draws published molecules without a bond that crosses another", () => {
    for (const m of library().filter((_, i) => i % 11 === 0)) {
      const points = place(m.chem);
      expect(crossings(points, m.chem.bonds), m.id).toBe(0);
      expect(clash(points, m.chem), m.id).toBeLessThan(0.6);
    }
  });

  it("puts one atom, or none, somewhere", () => {
    expect(place(perceive({ atoms: [{ el: "O", nH: 2 }], bonds: [] }))).toEqual([[0, 0]]);
  });
});

describe("clash", () => {
  it("counts bonds that cross and atoms inside a ring they do not belong to", () => {
    const square: Point[] = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const open = { bonds: [[0, 1], [2, 3]] as [number, number][], rings: [] };
    expect(crossings(square, [[0, 2], [1, 3]])).toBe(1);
    expect(crossings(square, open.bonds)).toBe(0);
    expect(clash(square, open)).toBe(0);
    const inside: Point[] = [...square, [1, 1]];
    expect(clash(inside, { bonds: [], rings: [[0, 1, 2, 3]] })).toBe(3);
  });
});

describe("beadShape", () => {
  const points: Point[] = [[0, 0], [1, 0], [2, 0], [5, 0]];
  it("follows the bonds and links the parts that are not bonded where they are nearest", () => {
    expect(beadShape([1], [], points)).toEqual([[1, 1]]);
    expect(beadShape([0, 1, 3], [[0, 1]], points)).toEqual([[0, 1], [1, 3]]);
    expect(beadShape([0, 1, 2], [[0, 1], [1, 2]], points)).toHaveLength(2);
  });
});

describe("bondLines", () => {
  it("draws one, two or three lines and stops them short of a written atom", () => {
    const chem = chain([["C", 3], ["C", 0], ["N", 0]]);
    const atoms: Point[] = [[0, 0], [10, 0], [20, 0]];
    const lines = bondLines(chem, atoms, 1.7);
    expect(lines.map((l) => l.length)).toEqual([1, 3]);
    expect(lines[0][0]).toEqual([[0, 0], [10, 0]]);
    expect(lines[1][0][1][0]).toBeLessThan(19);
  });
});

describe("placeLabels", () => {
  it("keeps names off each other and inside the picture", () => {
    const points: Point[] = [[60, 60], [90, 60], [120, 60], [150, 60]];
    const at = placeLabels(["SC5e", "SN4a"], [[75, 60], [135, 60]], [[[0, 1]], [[2, 3]]], points, [[0, 1], [1, 2], [2, 3]], { width: 210, height: 120, reach: 10, fontSize: 14 }) as Point[];
    for (const [x, y] of at) {
      expect(x).toBeGreaterThan(15);
      expect(x).toBeLessThan(195);
      expect(y).toBeGreaterThan(5);
      expect(y).toBeLessThan(115);
    }
    expect(Math.abs(at[0][0] - at[1][0]) > 30 || Math.abs(at[0][1] - at[1][1]) > 11).toBe(true);
  });

  it("leaves out the name of a bead that is nowhere", () => {
    expect(placeLabels(["TC4"], [null], [[]], [], [], { width: 100, height: 100, reach: 5, fontSize: 12 })).toEqual([null]);
  });
});

describe("depict", () => {
  it("fits every molecule into its picture and gives each bead a place", () => {
    for (const m of library().filter((_, i) => i % 29 === 0)) {
      const beads = m.beads.map((b) => ({ ...b, shared: [], charge: 0 }));
      const d = depict({ chem: m.chem, beads, xyz: [] }, 700);
      expect(d.width).toBe(700);
      expect(d.height).toBeGreaterThanOrEqual(210);
      expect(d.height).toBeLessThanOrEqual(525);
      for (const [x, y] of d.atoms) expect(x > 0 && x < 700 && y > 0 && y < d.height, m.id).toBe(true);
      expect(d.shapes).toHaveLength(m.beads.length);
      expect(d.labels.every((l) => l !== null), m.id).toBe(true);
    }
  });
});

describe("atomLetters", () => {
  const water = () => perceive({ atoms: [{ el: "O", nH: 2 }], bonds: [] });
  it("writes the element, its hydrogens and its charge, and leaves carbon out", () => {
    const chem = chain([["C", 3], ["O", 1]]);
    const at = atomLetters(chem, [[0, 0], [30, 0]], 10);
    expect(at.map((l) => l.text)).toEqual(["O", "H"]);
    // the H sits beside the O, away from the bond, on the same line
    expect(at[1].at[0]).toBeGreaterThan(at[0].at[0]);
    expect(at[1].at[1]).toBeCloseTo(at[0].at[1], 6);
    expect(atomLetters(water(), [[0, 0]], 10).map((l) => l.text)).toEqual(["O", "H", "2"]);
  });

  it("writes a charge and keeps it clear of the hydrogens", () => {
    const chem = perceive({ atoms: [{ el: "N", nH: 3 }, { el: "C", nH: 3 }], bonds: [[0, 1]] });
    expect(chem.q[0]).toBe(1);
    const at = atomLetters(chem, [[0, 0], [30, 0]], 10);
    expect(at.map((l) => l.text)).toEqual(["N", "H", "3", "+"]);
    expect(at[3].at[1]).toBeLessThan(at[0].at[1]); // the sign is raised
    const minus = perceive({ atoms: [{ el: "O", nH: 0 }, { el: "C", nH: 3 }], bonds: [[0, 1]] });
    expect(atomLetters(minus, [[0, 0], [30, 0]], 10).map((l) => l.text)).toEqual(["O", "\u2212"]);
  });

  it("puts the hydrogens on the side the bonds leave free", () => {
    // an OH on a chain that leaves to the right: the H goes left
    const chem = chain([["O", 1], ["C", 2], ["C", 3]]);
    const at = atomLetters(chem, [[0, 0], [30, 0], [60, 0]], 10);
    expect(at[1].text).toBe("H");
    expect(at[1].at[0]).toBeLessThan(at[0].at[0]);
  });

  it("writes a lone carbon out", () => {
    expect(atomLetters(perceive({ atoms: [{ el: "C", nH: 4 }], bonds: [] }), [[0, 0]], 10).map((l) => l.text)).toEqual(["C", "H", "4"]);
  });
});

describe("thumb", () => {
  it("shows a small molecule whole and cuts a large one around the bead", () => {
    const small = library().find((m) => m.chem.atoms.length === 6)!;
    const whole = thumb(small.chem, place(small.chem), small.beads[0].atoms);
    expect(whole.bonds.length).toBe(small.chem.bonds.reduce((t, _, k) => t + (small.chem.order[k] > 1 ? (small.chem.order[k] > 2 ? 3 : 2) : 1), 0));
    expect(whole.shape.length).toBeGreaterThan(0);
    const big = library().reduce((a, b) => (b.chem.atoms.length > a.chem.atoms.length ? b : a));
    const flat = place(big.chem);
    const last = [...big.beads].reverse().find((b) => b.atoms.length)!;
    const part = thumb(big.chem, flat, last.atoms);
    expect(part.bonds.length).toBeLessThan(big.chem.bonds.length);
    expect(part.shape.length).toBeGreaterThan(0);
    for (const [a, b] of part.shape) for (const p of [a, b]) {
      expect(p[0]).toBeGreaterThan(-20);
      expect(p[0]).toBeLessThan(part.width + 20);
    }
  });

  it("keeps more room at the edge of the box when the bonds are longer, so that the letters there are not cut", () => {
    // butane on a straight line, three bond lengths wide, in a box it only just fits
    const butane = chain([["C", 3], ["C", 2], ["C", 2], ["C", 3]]);
    const flat: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0]];
    const ends = (t: ReturnType<typeof thumb>) => t.bonds.flat().map((p) => p[0]);
    // bonds of 15.5: 13 at each side, as before
    const short = ends(thumb(butane, flat, [0, 1], { width: 68, height: 60 }));
    expect(Math.min(...short)).toBeCloseTo(13, 6);
    expect(Math.max(...short)).toBeCloseTo(55, 6);
    // bonds of 30: 0.9 * 30 - 1 = 26 at each side
    const long = ends(thumb(butane, flat, [0, 1], { width: 130, height: 90, bond: 30 }));
    expect(Math.min(...long)).toBeCloseTo(26, 6);
    expect(Math.max(...long)).toBeCloseTo(104, 6);
  });
});
