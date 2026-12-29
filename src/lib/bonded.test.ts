import { describe, expect, it } from "vitest";
import { apart, angle, angleTriples, forceConstant, GAS_CONSTANT, measure, readBonded, refine, spread, BOND_K_MOST } from "./bonded";

const ITP = `[ moleculetype ]
MOL 1

[ atoms ]
   1  C1     1   MOL   A     1    0.0
   2  C1     1   MOL   B     2    0.0
   3  SC4    1   MOL   C     3    0.0
   4  TC5    1   MOL   D     4    0.0
   5  TC5    1   MOL   E     5    0.0

[ bonds ]
; i    j  funct length  force
   1    2   1   0.470 17000 ; mapped, refine against the atomistic distribution
   2    3   1   0.400 17000 ; mapped

[ constraints ]
; i    j  funct length
   3    4   1   0.270 ; ring 1, mapped
   4    5   1   0.270 ; ring 1, mapped
   3    5   1   0.270 ; ring 1, mapped

[ exclusions ]
   3    4    5
`;

describe("readBonded", () => {
  it("lists the bonds and the constraints of a topology with their lengths", () => {
    expect(readBonded(ITP)).toEqual([
      { kind: "bond", beads: [0, 1], length: 0.47 },
      { kind: "bond", beads: [1, 2], length: 0.4 },
      { kind: "constraint", beads: [2, 3], length: 0.27 },
      { kind: "constraint", beads: [3, 4], length: 0.27 },
      { kind: "constraint", beads: [2, 4], length: 0.27 },
    ]);
  });

  it("fails on a bond line it cannot read", () => {
    expect(() => readBonded("[ bonds ]\n 1 x 1 0.47 17000\n")).toThrow(/line 2/);
  });
});

describe("angle", () => {
  it("gives 90 degrees for a right angle, 180 for a straight line, 60 in an even triangle", () => {
    expect(angle([1, 0, 0], [0, 0, 0], [0, 2, 0])).toBeCloseTo(90, 9);
    expect(angle([-1, 0, 0], [0, 0, 0], [3, 0, 0])).toBeCloseTo(180, 9);
    expect(angle([1, 0, 0], [0, 0, 0], [0.5, Math.sqrt(3) / 2, 0])).toBeCloseTo(60, 9);
  });

  it("fails where two of the points are the same", () => {
    expect(() => angle([0, 0, 0], [0, 0, 0], [1, 0, 0])).toThrow(/same place/);
  });
});

describe("angleTriples", () => {
  it("takes three beads in a row, but not three of a rigid ring frame", () => {
    // 1-2 and 2-3 are bonds, 3-4-5 a ring of constraints: 1-2-3, and 2-3-4 and 2-3-5 at the ring, none inside it
    expect(angleTriples(readBonded(ITP))).toEqual([[0, 1, 2], [1, 2, 3], [1, 2, 4]]);
  });
});

describe("spread", () => {
  it("gives the mean and the standard deviation of a sample", () => {
    const s = spread([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s.mean).toBe(5);
    expect(s.sd).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect([s.min, s.max]).toEqual([2, 9]);
  });

  it("gives no spread for one value and fails for none", () => {
    expect(spread([3]).sd).toBe(0);
    expect(() => spread([])).toThrow(/no values/);
  });
});

describe("forceConstant", () => {
  it("is RT / sd^2: 0.01 nm at 300 K gives 24943 kJ mol^-1 nm^-2", () => {
    expect(forceConstant(0.01, 300)).toBeCloseTo((GAS_CONSTANT * 300) / 1e-4, 6);
    expect(Math.round(forceConstant(0.01, 300))).toBe(24943);
  });

  it("has no end where nothing moves, and needs a temperature", () => {
    expect(forceConstant(0, 300)).toBe(Infinity);
    expect(() => forceConstant(0.01, 0)).toThrow(/temperature/);
  });
});

describe("measure and refine", () => {
  // three beads, positions in Angstrom: bead 2 at the corner; the bond 1-2 is 4.6 and 5.0 A long in the two frames,
  // the bond 2-3 always 4.0 A, the angle 90 degrees in both
  const written = readBonded("[ bonds ]\n 1 2 1 0.470 17000\n 2 3 1 0.400 17000\n");
  const model = [[4.7, 0, 0], [0, 0, 0], [0, 4, 0]];
  const frames = [
    [[4.6, 0, 0], [0, 0, 0], [0, 4, 0]],
    [[5.0, 0, 0], [0, 0, 0], [0, 4, 0]],
  ];
  const terms = measure(written, model, frames);

  it("measures lengths in nm and angles in degrees over the frames", () => {
    expect(terms.map((t) => t.kind)).toEqual(["bond", "bond", "angle"]);
    expect(terms[0].mean).toBeCloseTo(0.48, 12);
    expect(terms[0].sd).toBeCloseTo(Math.sqrt(2 * 0.02 ** 2), 12);
    expect(terms[0].model).toBe(0.47);
    expect(terms[1].sd).toBeCloseTo(0, 12);
    expect(terms[2]).toMatchObject({ beads: [0, 1, 2], model: 90 });
    expect(terms[2].mean).toBeCloseTo(90, 9);
  });

  it("writes the means and RT / sd^2 into the topology, adds the angles, and names what it had to cap", () => {
    const { text, notes } = refine("[ bonds ]\n; i j funct length force\n   1    2   1   0.470 17000 ; mapped\n   2    3   1   0.400 17000 ; mapped\n\n[ exclusions ]\n 1 3\n", terms, 300, 2);
    const k = Math.round((GAS_CONSTANT * 300) / (2 * 0.02 ** 2));
    expect(text).toContain(`   1    2   1   0.480 ${k} ; atomistic mean`);
    expect(text).toContain(`   2    3   1   0.400 ${BOND_K_MOST} ; atomistic mean`);
    expect(text).toMatch(/\[ angles \]\n; i {4}j {4}k {2}funct angle {2}force\n {3}1 {4}2 {4}3 {3}1 {3}90\.0 1000\.0 ;/);
    expect(text.indexOf("[ angles ]")).toBeLessThan(text.indexOf("[ exclusions ]"));
    expect(text.split("\n")[0]).toMatch(/2 frames of an atomistic trajectory at 300 K/);
    expect(notes).toHaveLength(2);
    expect(notes.join(" | ")).toMatch(/bond of beads 2-3 is stiffer than 50000/);
    expect(notes.join(" | ")).toMatch(/angle of beads 1-2-3 is stiffer than 1000/);
  });

  it("puts the angles at the end where nothing comes after the bonds, and fails on a bond that was not measured", () => {
    const { text } = refine("[ bonds ]\n   1    2   1   0.470 17000\n   2    3   1   0.400 17000", terms, 300, 2);
    expect(text.trimEnd().split("\n").pop()).toMatch(/^ {3}1 {4}2 {4}3 {3}1 {3}90\.0/);
    expect(() => refine("[ bonds ]\n   1    3   1   0.470 17000\n", terms, 300, 2)).toThrow(/beads 1 and 3 that was not measured/);
  });

  it("fails without frames", () => {
    expect(() => measure(written, model, [])).toThrow(/no frame/);
  });
});

describe("apart", () => {
  const terms = [
    { kind: "bond" as const, atoms: { mean: 0.25, sd: 0.006 }, model: { mean: 0.26, sd: 0.013 }, measured: { mean: 0.25, sd: 0.009 } },
    { kind: "constraint" as const, atoms: { mean: 0.32, sd: 0.007 }, model: { mean: 0.29, sd: 0.004 }, measured: { mean: 0.32, sd: 0.004 } },
    { kind: "angle" as const, atoms: { mean: 93, sd: 6 }, model: { mean: 113, sd: 27 }, measured: { mean: 95, sd: 5 } },
  ];

  it("is the mean absolute difference from the atoms, lengths (nm) and angles (degrees) apart", () => {
    expect(apart(terms, "model", false, "mean")).toBeCloseTo(0.02, 9);
    expect(apart(terms, "measured", false, "mean")).toBeCloseTo(0, 9);
    expect(apart(terms, "model", true, "mean")).toBe(20);
    expect(apart(terms, "model", true, "sd")).toBe(21);
    expect(apart(terms, "measured", true, "sd")).toBe(1);
  });

  it("says nothing where there is no such term", () => {
    expect(apart(terms.slice(0, 2), "model", true, "mean")).toBeNull();
  });
});
