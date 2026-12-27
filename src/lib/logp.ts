/**
 * How much the molecule likes oil over water, read off its beads.
 *
 * Martini bead types are chosen so that each one reproduces a measured partition free energy, so the free
 * energy of a whole molecule is close to the sum over its beads. This fits that sum on the published models
 * whose transfer free energy was simulated, and reports the error of leaving a molecule out, so a number that
 * comes out here is never mistaken for a simulation of your own molecule.
 *
 * Units: free energies in kJ/mol, logP dimensionless. dG = RT ln10 * logP with RT ln10 = 5.708 kJ/mol at
 * 298.15 K, the convention of the Martini metabolome paper (a positive dG means the molecule prefers octanol).
 */
import { splitType } from "./typing";

/** kJ/mol: R T ln 10 at 298.15 K, with R = 8.314462618e-3 kJ/(mol K). */
export const RT_LN10 = 8.314462618e-3 * 298.15 * Math.LN10;

export type Size = "R" | "S" | "T";

/** The size a bead type stands for: R four heavy atoms, S three, T two. */
export function sizeOf(type: string): Size {
  return type.startsWith("S") ? "S" : type.startsWith("T") ? "T" : "R";
}

/**
 * The group a bead counts as: its family and level, and for charged beads the sign of the charge. Labels
 * such as a, d or h change how a bead meets its neighbours but hardly how it shares out between oil and water.
 */
export type Detail = "level" | "label";

export function group(type: string, charge = 0, detail: Detail = "level"): string {
  const { family, level, labels } = splitType(type);
  if (family === "Q") return charge < 0 ? "Q-" : charge > 0 ? "Q+" : "Q";
  if (family === "D") return "D";
  const tail = detail === "label" && labels ? labels.replace(/[^adhr]/g, "") : "";
  return `${family}${level || ""}${tail}`;
}

export interface LogPModel {
  /** the groups in the order of the weights */
  groups: string[];
  /** kJ/mol that one bead of each group adds, at R size */
  weights: number[];
  /** how much of an R bead's share an S or a T bead carries */
  size: Record<Size, number>;
  /** kJ/mol added once per molecule */
  constant: number;
  /** the ridge strength the weights were fitted with */
  lambda: number;
  /** how many molecules were fitted */
  trained: number;
  /** the free energies that were fitted, kJ/mol: nothing outside this is worth saying */
  range: { min: number; max: number };
  /** (X'X + lambda I)^-1, to say how far a new molecule stands from the ones fitted */
  inverse: number[][];
  /** leaving each molecule out in turn: kJ/mol */
  loo: { rmse: number; mae: number; r2: number };
  /** against measured logP, where the library has one */
  experiment: { molecules: number; rmse: number; mae: number; r2: number };
  /** whether the labels on a type (a, d, h, r) were kept apart */
  detail: Detail;
  /** what the numbers came from */
  source: string;
}

export interface FitRow {
  id: string;
  /** the bead types of the molecule, in any order */
  types: string[];
  /** the charge of each bead, same order */
  charges: number[];
  /** the transfer free energy in kJ/mol */
  dG: number;
}

/** Solves A x = b for a symmetric positive definite A, by Cholesky. A and b are left alone. */
export function solveSymmetric(A: readonly (readonly number[])[], b: readonly number[]): number[] {
  const n = b.length;
  if (A.length !== n || A.some((row) => row.length !== n)) throw new Error(`the matrix is ${A.length}x${A[0]?.length ?? 0} but the right hand side has ${n} entries`);
  const L: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = A[i][j];
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
      if (i === j) {
        if (sum <= 1e-12) throw new Error(`the matrix is not positive definite at row ${i} (${sum.toExponential(2)}): add more ridge`);
        L[i][i] = Math.sqrt(sum);
      } else L[i][j] = sum / L[j][j];
    }
  }
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = b[i];
    for (let k = 0; k < i; k++) sum -= L[i][k] * y[k];
    y[i] = sum / L[i][i];
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i];
    for (let k = i + 1; k < n; k++) sum -= L[k][i] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}

/** The row of a molecule: how many beads of each group it has, counted with the size factor, and a 1 at the end. */
export function featureRow(types: readonly string[], charges: readonly number[], groups: readonly string[], size: Record<Size, number>, detail: Detail = "level"): number[] {
  if (types.length !== charges.length) throw new Error(`${types.length} bead types but ${charges.length} charges`);
  const row = new Array<number>(groups.length + 1).fill(0);
  row[groups.length] = 1;
  types.forEach((type, i) => {
    const at = groups.indexOf(group(type, charges[i], detail));
    if (at < 0) return; // a group nothing was fitted on: it adds nothing and the caller is told
    row[at] += size[sizeOf(type)];
  });
  return row;
}

/** Which bead groups of a molecule the model has never seen. */
export function unknownGroups(types: readonly string[], charges: readonly number[], model: LogPModel): string[] {
  return [...new Set(types.map((t, i) => group(t, charges[i], model.detail)).filter((g) => !model.groups.includes(g)))];
}

function ridge(X: readonly number[][], y: readonly number[], lambda: number): { weights: number[]; hat: number[]; inverse: number[][] } {
  const p = X[0].length;
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => X.reduce((t, row) => t + row[i] * row[j], 0) + (i === j && i < p - 1 ? lambda : 0)));
  const b = Array.from({ length: p }, (_, i) => X.reduce((t, row, k) => t + row[i] * y[k], 0));
  const weights = solveSymmetric(A, b);
  // (X'X + lambda I)^-1, column by column: its diagonal in X gives the leave-one-out error, and it
  // measures how far a new molecule stands from the ones that were fitted
  const inverse = A.map((_, j) => solveSymmetric(A, A.map((__, i) => (i === j ? 1 : 0))));
  const hat = X.map((row) => row.reduce((t, x, i) => t + x * row.reduce((u, z, k) => u + inverse[i][k] * z, 0), 0));
  return { weights, hat, inverse };
}

const rms = (xs: readonly number[]) => Math.sqrt(xs.reduce((t, x) => t + x * x, 0) / Math.max(1, xs.length));

/** Fits the sum over beads on molecules whose transfer free energy is known. */
export function fitLogP(rows: readonly FitRow[], options: { lambdas?: number[]; sizes?: number[][]; details?: Detail[]; source?: string } = {}): LogPModel {
  if (rows.length < 20) throw new Error(`fitting the free energy needs at least 20 molecules, got ${rows.length}`);
  const y = rows.map((r) => r.dG);
  const spread = y.reduce((t, v) => t + (v - y.reduce((s, x) => s + x, 0) / y.length) ** 2, 0);
  let best: { model: LogPModel; score: number } | null = null;
  for (const detail of options.details ?? (["level", "label"] as Detail[]))
  for (const [s, tt] of options.sizes ?? [[1, 1], [0.95, 0.85], [0.9, 0.75], [0.8, 0.6], [0.75, 0.5], [0.6, 0.35], [0.5, 0.25]]) {
    const groups = [...new Set(rows.flatMap((r) => r.types.map((t, i) => group(t, r.charges[i], detail))))].sort();
    const size: Record<Size, number> = { R: 1, S: s, T: tt };
    const X = rows.map((r) => featureRow(r.types, r.charges, groups, size, detail));
    for (const lambda of options.lambdas ?? [0.01, 0.1, 0.5, 1, 2, 5, 10, 25, 50]) {
      const { weights, hat, inverse } = ridge(X, y, lambda);
      const left = X.map((row, k) => {
        const fitted = row.reduce((t, x, i) => t + x * weights[i], 0);
        return (y[k] - fitted) / Math.max(1e-6, 1 - hat[k]);
      });
      const score = rms(left);
      if (best && score >= best.score) continue;
      best = {
        score,
        model: {
          groups,
          weights: weights.slice(0, groups.length),
          size,
          constant: weights[groups.length],
          lambda,
          trained: rows.length,
          range: { min: Math.min(...y), max: Math.max(...y) },
          inverse,
          loo: { rmse: score, mae: left.reduce((t, e) => t + Math.abs(e), 0) / left.length, r2: 1 - (score * score * left.length) / spread },
          experiment: { molecules: 0, rmse: NaN, mae: NaN, r2: NaN },
          detail,
          source: options.source ?? "",
        },
      };
    }
  }
  if (!best) throw new Error("no fit was tried: give at least one ridge strength and one size factor");
  return best.model;
}

export interface LogPEstimate {
  /** how far this molecule stands from the ones the fit was made on: 2p/n and above is far */
  leverage: number;
  /** false when the answer falls outside the free energies that were fitted */
  inRange: boolean;
  /** false when it stands too far out for the number to mean much */
  inDomain: boolean;
  /** kJ/mol, positive when the molecule prefers octanol */
  dG: number;
  /** the same thing as a partition coefficient */
  logP: number;
  /** one standard error from leaving molecules out while fitting, in the same units */
  dGsd: number;
  logPsd: number;
  /** bead groups the model never saw, so the number is worth less */
  unknown: string[];
}

/** What the model says about a molecule. */
export function estimateLogP(types: readonly string[], charges: readonly number[], model: LogPModel): LogPEstimate {
  const row = featureRow(types, charges, model.groups, model.size, model.detail);
  const dG = row.reduce((t, x, i) => t + x * (i < model.groups.length ? model.weights[i] : model.constant), 0);
  const unknown = unknownGroups(types, charges, model);
  // x' (X'X + lambda I)^-1 x: small for a molecule like the ones fitted, large for one unlike them
  const leverage = model.inverse ? row.reduce((t, x, i) => t + x * row.reduce((u, z, k) => u + model.inverse[i][k] * z, 0), 0) : 0;
  const spread = model.loo.rmse * Math.sqrt(1 + Math.max(0, leverage));
  const margin = 2 * model.loo.rmse;
  const inRange = dG >= model.range.min - margin && dG <= model.range.max + margin;
  return {
    dG,
    logP: dG / RT_LN10,
    dGsd: spread,
    logPsd: spread / RT_LN10,
    unknown,
    leverage,
    inRange,
    inDomain: inRange && unknown.length === 0 && leverage <= (2 * (model.groups.length + 1)) / model.trained,
  };
}
