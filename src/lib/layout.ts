/**
 * Where to draw the atoms: the real positions flattened onto their best plane, or a layout from the bonds alone
 * when the file holds no positions. The numbers are in the unit that came in (Angstrom) or arbitrary.
 */
import { neighbours } from "./graph";
import type { Chem } from "./perceive";

export type Point = [number, number];

/** The two directions in which the points spread out most, and the mean. */
function axes(xyz: readonly (readonly number[])[]): { centre: number[]; e1: number[]; e2: number[] } {
  const centre = [0, 1, 2].map((c) => xyz.reduce((t, p) => t + p[c], 0) / xyz.length);
  const rel = xyz.map((p) => [0, 1, 2].map((c) => p[c] - centre[c]));
  // power iteration on the covariance matrix: cheap and enough for a drawing
  const cov = [0, 1, 2].map((a) => [0, 1, 2].map((b) => rel.reduce((t, p) => t + p[a] * p[b], 0) / rel.length));
  const times = (v: number[]) => cov.map((row) => row.reduce((t, x, k) => t + x * v[k], 0));
  const unit = (v: number[]) => {
    const n = Math.hypot(...v);
    return n > 1e-12 ? v.map((x) => x / n) : [1, 0, 0];
  };
  let e1 = unit([1, 0.3, 0.1]);
  for (let k = 0; k < 60; k++) e1 = unit(times(e1));
  const across = (v: number[]) => {
    const d = v.reduce((t, x, c) => t + x * e1[c], 0);
    return v.map((x, c) => x - d * e1[c]);
  };
  let e2 = unit([0.2, 1, 0.4]);
  for (let k = 0; k < 60; k++) {
    const v = across(times(e2));
    if (Math.hypot(...v) <= 1e-9 * (cov[0][0] + cov[1][1] + cov[2][2])) {
      // a straight molecule spreads out in one direction only: any direction across it will do
      const least = e1.reduce((best, x, c) => (Math.abs(x) < Math.abs(e1[best]) ? c : best), 0);
      e2 = unit(across([0, 1, 2].map((c) => (c === least ? 1 : 0))));
      break;
    }
    e2 = unit(v);
  }
  return { centre, e1, e2 };
}

/** The positions flattened onto the plane they spread out in most. */
export function project(xyz: readonly (readonly number[])[]): Point[] {
  if (!xyz.length) return [];
  if (xyz.length === 1) return [[0, 0]];
  const { centre, e1, e2 } = axes(xyz);
  return xyz.map((p) => {
    const rel = [0, 1, 2].map((c) => p[c] - centre[c]);
    return [rel.reduce((t, x, c) => t + x * e1[c], 0), rel.reduce((t, x, c) => t + x * e2[c], 0)] as Point;
  });
}

/**
 * A drawing of the molecule from its bonds alone: atoms are pushed apart and bonds pulled to one length, from a
 * fixed start, so the same molecule always comes out the same way.
 */
export function springLayout(chem: Chem, length = 1.5, steps = 400): Point[] {
  const n = chem.atoms.length;
  if (!n) return [];
  const nbr = neighbours(n, chem.bonds);
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const p: Point[] = Array.from({ length: n }, (_, i) => [Math.cos(i) * length * Math.sqrt(n) * random(), Math.sin(i * 1.7) * length * Math.sqrt(n) * random()]);
  for (let step = 0; step < steps; step++) {
    const force: Point[] = Array.from({ length: n }, () => [0, 0]);
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = p[j][0] - p[i][0];
        const dy = p[j][1] - p[i][1];
        const d = Math.max(0.05, Math.hypot(dx, dy));
        const bonded = nbr[i].includes(j);
        // bonds pull to `length`, everything else pushes apart
        const f = bonded ? (d - length) * 0.5 : -Math.min(2, (length * length) / (d * d)) * 0.25;
        force[i][0] += (f * dx) / d;
        force[i][1] += (f * dy) / d;
        force[j][0] -= (f * dx) / d;
        force[j][1] -= (f * dy) / d;
      }
    const damp = 0.6 * (1 - step / steps);
    for (let i = 0; i < n; i++) {
      p[i][0] += damp * force[i][0];
      p[i][1] += damp * force[i][1];
    }
  }
  return p;
}

/** Points scaled and moved so that they fill a box of `width` by `height` with `pad` left around them. */
export function fit(points: readonly Point[], width: number, height: number, pad = 16): Point[] {
  if (!points.length) return [];
  const xs = points.map((q) => q[0]);
  const ys = points.map((q) => q[1]);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), 1e-6);
  const high = Math.max(Math.max(...ys) - Math.min(...ys), 1e-6);
  const scale = Math.min((width - 2 * pad) / span, (height - 2 * pad) / high);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return points.map((q) => [width / 2 + (q[0] - cx) * scale, height / 2 - (q[1] - cy) * scale] as Point);
}

/** The distance between the nearest two points, for choosing how big to draw things. */
export function closest(points: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) best = Math.min(best, Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]));
  return Number.isFinite(best) ? best : 1;
}
