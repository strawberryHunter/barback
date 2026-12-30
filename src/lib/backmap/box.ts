/** Periodic box math for rectangular and general triclinic boxes (rhombic dodecahedron, octahedron, hexagonal). */

/**
 * Either three sides `[Lx, Ly, Lz]` for a rectangular box, or GROMACS's nine-number `.gro` vector tuple
 * `[v1x, v2y, v3z, v1y, v1z, v2x, v2z, v3x, v3y]` where:
 *   a = [v1x, v1y, v1z]
 *   b = [v2x, v2y, v2z]
 *   c = [v3x, v3y, v3z]
 */
export type Box =
  | [number, number, number]
  | [number, number, number, number, number, number, number, number, number];

export interface Lattice {
  /** Lattice vectors a, b, c in the same unit as the input box (nm or Angstrom). */
  a: [number, number, number];
  b: [number, number, number];
  c: [number, number, number];
  /** Row-major 3x3 inverse of M = [a b c]. */
  inv: [number, number, number, number, number, number, number, number, number];
  /** Perpendicular heights between opposite faces: 1 / ||row_k(inv)||. */
  heights: [number, number, number];
  /** (min(heights) / 2)^2: when |d|^2 <= insphere2, rounded fractional shift is already exact MIC. */
  insphere2: number;
  isRectangular: boolean;
  volume: number;
}

/** Build a precomputed Lattice from a 3- or 9-number GROMACS box. Throws on zero or non-finite volume. */
export function lattice(box: readonly number[]): Lattice {
  if (box.length !== 3 && box.length !== 9) {
    throw new Error(`A box needs 3 or 9 numbers, not ${box.length}.`);
  }
  const isRectangular = box.length === 3 || box.slice(3).every((v) => Math.abs(v) < 1e-12);
  const a: [number, number, number] = isRectangular ? [box[0], 0, 0] : [box[0], box[3], box[4]];
  const b: [number, number, number] = isRectangular ? [0, box[1], 0] : [box[5], box[1], box[6]];
  const c: [number, number, number] = isRectangular ? [0, 0, box[2]] : [box[7], box[8], box[2]];

  const det =
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    b[0] * (a[1] * c[2] - a[2] * c[1]) +
    c[0] * (a[1] * b[2] - a[2] * b[1]);

  if (!Number.isFinite(det) || Math.abs(det) < 1e-6) {
    throw new Error("The box has zero volume and cannot hold periodic images.");
  }

  const invDet = 1 / det;
  // Adjugate of M = [a b c] (columns a, b, c), divided by det.
  const inv: Lattice["inv"] = [
    (b[1] * c[2] - c[1] * b[2]) * invDet,
    (c[0] * b[2] - b[0] * c[2]) * invDet,
    (b[0] * c[1] - c[0] * b[1]) * invDet,
    (c[1] * a[2] - a[1] * c[2]) * invDet,
    (a[0] * c[2] - c[0] * a[2]) * invDet,
    (c[0] * a[1] - a[0] * c[1]) * invDet,
    (a[1] * b[2] - b[1] * a[2]) * invDet,
    (b[0] * a[2] - a[0] * b[2]) * invDet,
    (a[0] * b[1] - b[0] * a[1]) * invDet,
  ];

  const heights: [number, number, number] = [
    1 / Math.hypot(inv[0], inv[1], inv[2]),
    1 / Math.hypot(inv[3], inv[4], inv[5]),
    1 / Math.hypot(inv[6], inv[7], inv[8]),
  ];
  const minH = Math.min(heights[0], heights[1], heights[2]);
  return {
    a,
    b,
    c,
    inv,
    heights,
    insphere2: (0.5 * minH) ** 2,
    isRectangular,
    volume: Math.abs(det),
  };
}

/** Exact minimum-image displacement vector for both rectangular and skewed triclinic cells. */
export function minImage(dx: number, dy: number, dz: number, lat: Lattice): [number, number, number] {
  const { a, b, c, inv } = lat;
  if (lat.isRectangular) {
    return [
      dx - a[0] * Math.round(dx / a[0]),
      dy - b[1] * Math.round(dy / b[1]),
      dz - c[2] * Math.round(dz / c[2]),
    ];
  }
  const fx0 = inv[0] * dx + inv[1] * dy + inv[2] * dz;
  const fy0 = inv[3] * dx + inv[4] * dy + inv[5] * dz;
  const fz0 = inv[6] * dx + inv[7] * dy + inv[8] * dz;
  const fx = fx0 - Math.round(fx0);
  const fy = fy0 - Math.round(fy0);
  const fz = fz0 - Math.round(fz0);

  let bx = a[0] * fx + b[0] * fy + c[0] * fz;
  let by = a[1] * fx + b[1] * fy + c[1] * fz;
  let bz = a[2] * fx + b[2] * fy + c[2] * fz;
  let best2 = bx * bx + by * by + bz * bz;

  if (best2 > lat.insphere2) {
    const cx0 = bx;
    const cy0 = by;
    const cz0 = bz;
    for (let ia = -1; ia <= 1; ia++) {
      for (let ib = -1; ib <= 1; ib++) {
        for (let ic = -1; ic <= 1; ic++) {
          if (ia === 0 && ib === 0 && ic === 0) continue;
          const tx = cx0 + ia * a[0] + ib * b[0] + ic * c[0];
          const ty = cy0 + ia * a[1] + ib * b[1] + ic * c[1];
          const tz = cz0 + ia * a[2] + ib * b[2] + ic * c[2];
          const d2 = tx * tx + ty * ty + tz * tz;
          if (d2 < best2) {
            best2 = d2;
            bx = tx;
            by = ty;
            bz = tz;
          }
        }
      }
    }
  }
  return [bx, by, bz];
}

/** Wrapped fractional coordinates in [0, 1) for a Cartesian point. */
export function fractional(x: number, y: number, z: number, lat: Lattice): [number, number, number] {
  const { inv } = lat;
  const wrap = (v: number) => {
    const w = v - Math.floor(v);
    return w >= 1 || w < 0 ? 0 : w;
  };
  return [
    wrap(inv[0] * x + inv[1] * y + inv[2] * z),
    wrap(inv[3] * x + inv[4] * y + inv[5] * z),
    wrap(inv[6] * x + inv[7] * y + inv[8] * z),
  ];
}

/** The 8 corners of a box parallelepiped indexed by bitmask (1: a, 2: b, 4: c). */
export function boxCorners(box: readonly number[]): [number, number, number][] {
  const { a, b, c } = lattice(box);
  return Array.from({ length: 8 }, (_, i) => {
    const sa = i & 1 ? 1 : 0;
    const sb = i & 2 ? 1 : 0;
    const sc = i & 4 ? 1 : 0;
    return [
      sa * a[0] + sb * b[0] + sc * c[0],
      sa * a[1] + sb * b[1] + sc * c[1],
      sa * a[2] + sb * b[2] + sc * c[2],
    ];
  });
}

/** Longest body diagonal across the box parallelepiped. */
export function boxDiagonal(box: readonly number[]): number {
  const { a, b, c } = lattice(box);
  const mag = (sb: number, sc: number) =>
    Math.hypot(a[0] + sb * b[0] + sc * c[0], a[1] + sb * b[1] + sc * c[1], a[2] + sb * b[2] + sc * c[2]);
  return Math.max(mag(1, 1), mag(1, -1), mag(-1, 1), mag(-1, -1));
}

/** Convert PDB CRYST1 lengths and angles (degrees) into a 3-number rectangular or 9-number GROMACS box. */
export function cryst1ToBox(a: number, b: number, c: number, alpha: number, beta: number, gamma: number): Box {
  if ([alpha, beta, gamma].every((ang) => Math.abs(ang - 90) <= 1e-3)) {
    return [a, b, c];
  }
  const rad = Math.PI / 180;
  const cosA = Math.cos(alpha * rad);
  const cosB = Math.cos(beta * rad);
  const cosG = Math.cos(gamma * rad);
  const sinG = Math.sin(gamma * rad);
  if (sinG <= 1e-6) throw new Error(`Invalid triclinic box angles (${alpha}, ${beta}, ${gamma}).`);
  const bx = b * cosG;
  const by = b * sinG;
  const cx = c * cosB;
  const cy = (c * (cosA - cosB * cosG)) / sinG;
  const cz2 = c * c - cx * cx - cy * cy;
  if (cz2 <= 1e-9) throw new Error(`Invalid triclinic box angles (${alpha}, ${beta}, ${gamma}).`);
  const cz = Math.sqrt(cz2);
  return [a, by, cz, 0, 0, bx, 0, cx, cy];
}
