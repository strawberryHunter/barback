import { describe, expect, it } from "vitest";
import { estimateLogP, featureRow, fitLogP, group, RT_LN10, sizeOf, solveSymmetric, unknownGroups, type FitRow } from "./logp";

describe("logp", () => {
  it("knows the conversion between a free energy and a partition coefficient", () => {
    expect(RT_LN10).toBeCloseTo(5.708, 3); // kJ/mol at 298.15 K
  });

  it("reads the size and the group off a bead type", () => {
    expect(sizeOf("P4")).toBe("R");
    expect(sizeOf("SN4a")).toBe("S");
    expect(sizeOf("TC5e")).toBe("T");
    expect(group("TC5e")).toBe("C5");
    expect(group("TC5e", 0, "label")).toBe("C5");
    expect(group("SN4a", 0, "label")).toBe("N4a");
    expect(group("SN4a")).toBe("N4");
    expect(group("Q5n", -1)).toBe("Q-");
    expect(group("Q5n", 1)).toBe("Q+");
    expect(group("D", -2)).toBe("D");
  });

  it("solves a small system and says when it cannot", () => {
    const x = solveSymmetric(
      [
        [4, 1],
        [1, 3],
      ],
      [1, 2],
    );
    expect(x[0]).toBeCloseTo(1 / 11, 9);
    expect(x[1]).toBeCloseTo(7 / 11, 9);
    expect(() =>
      solveSymmetric(
        [
          [0, 0],
          [0, 0],
        ],
        [1, 1],
      ),
    ).toThrow(/not positive definite/);
    expect(() => solveSymmetric([[1]], [1, 2])).toThrow(/right hand side/);
  });

  it("counts the beads of a molecule with the size factor", () => {
    const row = featureRow(["P4", "SP4", "TC5"], [0, 0, 0], ["C5", "P4"], { R: 1, S: 0.8, T: 0.6 });
    expect(row).toEqual([0.6, 1.8, 1]); // one T of C5, an R and an S of P4, and the constant
    expect(featureRow(["X1"], [0], ["C5"], { R: 1, S: 1, T: 1 })).toEqual([0, 1]); // a group the fit never saw
    expect(() => featureRow(["P4"], [], ["P4"], { R: 1, S: 1, T: 1 })).toThrow(/1 bead types but 0 charges/);
  });

  it("finds back weights it was given", () => {
    // a made-up world: every C4 bead is worth +5 kJ/mol, every P2 bead -4, and every molecule +1
    const truth: Record<string, number> = { C4: 5, P2: -4 };
    const rows: FitRow[] = [];
    for (let i = 0; i < 60; i++) {
      const types = [...Array((i % 4) + 1).fill("C4"), ...Array((i % 3) + 1).fill("P2")];
      const dG = 1 + types.reduce((t, x) => t + truth[x], 0);
      rows.push({ id: `m${i}`, types, charges: types.map(() => 0), dG });
    }
    const model = fitLogP(rows, { details: ["level"], sizes: [[1, 1]], lambdas: [1e-6] });
    expect(model.groups).toEqual(["C4", "P2"]);
    expect(model.weights[0]).toBeCloseTo(5, 2);
    expect(model.weights[1]).toBeCloseTo(-4, 2);
    expect(model.constant).toBeCloseTo(1, 2);
    expect(model.loo.rmse).toBeLessThan(0.01);
    expect(model.loo.r2).toBeGreaterThan(0.999);

    const got = estimateLogP(["C4", "C4", "P2"], [0, 0, 0], model);
    expect(got.dG).toBeCloseTo(7, 2);
    expect(got.logP).toBeCloseTo(7 / RT_LN10, 2);
    expect(got.unknown).toEqual([]);
    expect(got.inRange).toBe(true);
    expect(got.inDomain).toBe(true);
    // the fitted free energies run from -11 to +21 kJ/mol here, so a molecule far above that is refused
    const far = estimateLogP(Array(20).fill("C4"), Array(20).fill(0), model);
    expect(far.inRange).toBe(false);
    expect(far.inDomain).toBe(false);
  });

  it("owns up to bead groups it has never seen", () => {
    const rows: FitRow[] = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, types: ["C1", "P4"], charges: [0, 0], dG: i % 7 }));
    const model = fitLogP(rows, { details: ["level"], sizes: [[1, 1]], lambdas: [1] });
    expect(unknownGroups(["C1", "X2"], [0, 0], model)).toEqual(["X2"]);
    expect(estimateLogP(["C1", "X2"], [0, 0], model).unknown).toEqual(["X2"]);
  });

  it("refuses to fit on almost nothing", () => {
    expect(() => fitLogP([{ id: "a", types: ["C1"], charges: [0], dG: 1 }])).toThrow(/at least 20 molecules/);
  });
});
