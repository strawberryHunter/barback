/**
 * Paints molecules the way Irving Geis and David Goodsell drew them: flat spheres with one darker crescent and an ink
 * line where a shape or the depth changes. No WebGL: every sphere is cast once into an owner and a depth per pixel, and
 * the colours and lines follow from those two. The same spheres, colours and size always give the same picture.
 */
import { splitType } from "./typing";

export type Vec = readonly [number, number, number];

/** A sphere in Å; x to the right, y up, z towards the reader. */
export interface Sphere {
  x: number;
  y: number;
  z: number;
  r: number;
  fill: string;
  line: string;
  /** a figure has the heavy line, what lies behind it a thin one */
  figure: boolean;
}

/** The painter's box. Bead families keep the hue they have everywhere on the page (colours.ts), in a softer tone. */
export const PAINT = {
  ground: "#17535c",
  water: "#1a5861",
  hydrogen: "#1e606a",
  waterLine: "#144a53",
  ink: "#0c2226",
  family: { P: "#6fa8dc", N: "#9fd6b8", C: "#f2c14e", X: "#c79bdc", Q: "#f0785a", D: "#b9cf6a" } as Record<string, string>,
  element: { C: "#e9dfc8", N: "#6fa8dc", O: "#f0785a", P: "#f2b134", S: "#f2dc5d", F: "#b9cf6a", Cl: "#b9cf6a", Br: "#c98a5b", I: "#c79bdc", H: "#f7f3e6" } as Record<string, string>,
  other: "#b8c4c0",
};

/** Radii in Å: van der Waals for atoms, half the diameter sigma (0.34, 0.41, 0.47 nm) for beads. */
const ATOM: Record<string, number> = { C: 1.7, N: 1.55, O: 1.52, P: 1.8, S: 1.8, F: 1.47, Cl: 1.75, Br: 1.85, I: 1.98, H: 1.1 };
const BEAD = { T: 1.7, S: 2.05, R: 2.35 };

export const atomRadius = (el: string): number => ATOM[el] ?? 1.8;
export const beadRadius = (type: string): number => BEAD[splitType(type).size as keyof typeof BEAD] ?? BEAD.R;
export const beadPaint = (type: string): string => {
  const paint = PAINT.family[splitType(type).family];
  if (!paint) throw new Error(`${type}: beads of this family are not painted`);
  return paint;
};

/** Random numbers from 0 to 1 that are the same on every visit. */
export function steady(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** The axes of a cloud of points, longest first, as rows of a right-handed rotation. */
export function axes(points: readonly Vec[]): { middle: Vec; rows: [Vec, Vec, Vec] } {
  if (!points.length) throw new Error("there is nothing to turn: no points");
  const middle = [0, 1, 2].map((k) => points.reduce((t, p) => t + p[k], 0) / points.length) as unknown as Vec;
  const spread = (i: number, j: number) => points.reduce((t, p) => t + (p[i] - middle[i]) * (p[j] - middle[j]), 0);
  const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => spread(i, j)));
  // Jacobi rotations of the symmetric 3 x 3 matrix
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 24; sweep++)
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
      if (Math.abs(m[p][q]) < 1e-12) continue;
      const a = 0.5 * Math.atan2(2 * m[p][q], m[q][q] - m[p][p]);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      for (let k = 0; k < 3; k++) [m[k][p], m[k][q]] = [c * m[k][p] - s * m[k][q], s * m[k][p] + c * m[k][q]];
      for (let k = 0; k < 3; k++) [m[p][k], m[q][k]] = [c * m[p][k] - s * m[q][k], s * m[p][k] + c * m[q][k]];
      for (let k = 0; k < 3; k++) [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
    }
  const order = [0, 1, 2].sort((a, b) => m[b][b] - m[a][a]);
  const column = (k: number): Vec => [v[0][order[k]], v[1][order[k]], v[2][order[k]]];
  const [x, y] = [column(0), column(1)];
  const z: Vec = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { middle, rows: [x, y, z] };
}

export interface PlateMolecule {
  atoms: readonly { el: string }[];
  xyz: readonly Vec[];
  beads: readonly { type: string }[];
  positions: readonly Vec[];
}

/** Atoms and beads of a molecule as spheres, lying along the page with their middle at 0, turned about that axis by `roll` degrees; the width and height they need. */
export function figures(m: PlateMolecule, roll = 0): { atoms: Sphere[]; beads: Sphere[]; width: number; height: number } {
  if (m.xyz.length < m.atoms.length || m.positions.length !== m.beads.length) throw new Error(`${m.xyz.length} places for ${m.atoms.length} atoms, ${m.positions.length} for ${m.beads.length} beads`);
  const places = m.xyz.slice(0, m.atoms.length);
  const { middle, rows } = axes(places);
  // the longest axis has no direction of its own: the end with fewer carbons goes to the right
  const along = (p: Vec) => rows[0].reduce((t, r, k) => t + r * (p[k] - middle[k]), 0);
  const lean = m.atoms.reduce((t, a, i) => t + (a.el === "C" ? -1 : 1) * along(places[i]), 0);
  const turn = lean < 0 ? [-1, -1, 1] : [1, 1, 1];
  const [cos, sin] = [Math.cos((roll * Math.PI) / 180), Math.sin((roll * Math.PI) / 180)];
  const put = (p: Vec): Vec => {
    const [x, y, z] = rows.map((row, k) => turn[k] * row.reduce((t, r, j) => t + r * (p[j] - middle[j]), 0));
    return [x, cos * y - sin * z, sin * y + cos * z];
  };
  const sphere = ([x, y, z]: Vec, r: number, fill: string): Sphere => ({ x, y, z, r, fill, line: PAINT.ink, figure: true });
  const atoms = places.map((p, i) => sphere(put(p), atomRadius(m.atoms[i].el), PAINT.element[m.atoms[i].el] ?? PAINT.other));
  const beads = m.positions.map((p, i) => sphere(put(p), beadRadius(m.beads[i].type), beadPaint(m.beads[i].type)));
  const all = [...atoms, ...beads];
  const reach = (k: "x" | "y") => [Math.min(...all.map((s) => s[k] - s.r)), Math.max(...all.map((s) => s[k] + s.r))];
  const [[x0, x1], [y0, y1]] = [reach("x"), reach("y")];
  const moved = (s: Sphere): Sphere => ({ ...s, x: s.x - (x0 + x1) / 2, y: s.y - (y0 + y1) / 2 });
  return { atoms: atoms.map(moved), beads: beads.map(moved), width: x1 - x0, height: y1 - y0 };
}

/** Water behind a figure, in Å around the middle: one regular bead, or the four molecules it stands for, at every place. */
export function water(width: number, height: number, as: "beads" | "atoms", seed = 7): Sphere[] {
  const step = 4.7;
  const next = steady(seed);
  const out: Sphere[] = [];
  const add = (x: number, y: number, z: number, r: number, fill: string) => out.push({ x, y, z, r, fill, line: PAINT.waterLine, figure: false });
  const [nx, ny] = [Math.ceil(width / step) + 2, Math.ceil(height / (step * 0.87)) + 2];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const jitter = () => (next() - 0.5) * 1.1;
      const [x, y, z] = [(i - (nx - 1) / 2 + (j % 2) / 2) * step + jitter(), (j - (ny - 1) / 2) * step * 0.87 + jitter(), -14 + jitter()];
      const turn = next() * Math.PI;
      const way = [next(), next(), next(), next()]; // drawn for both pictures, so that the water stands at the same places
      if (as === "beads") add(x, y, z, 2.35, PAINT.water);
      else
        way.forEach((w, k) => {
          const [ox, oy] = [x + 1.45 * Math.cos(turn + (k * Math.PI) / 2), y + 1.45 * Math.sin(turn + (k * Math.PI) / 2)];
          add(ox, oy, z + (w - 0.5), 1.35, PAINT.water);
          for (const a of [w * 6.28, w * 6.28 + 1.82]) add(ox + 0.95 * Math.cos(a), oy + 0.95 * Math.sin(a), z + (w - 0.5) + 0.2, 0.85, PAINT.hydrogen);
        });
    }
  return out;
}

export interface Cast {
  /** the sphere that is seen at a pixel, or -1 */
  owner: Int32Array;
  depth: Float32Array;
  /** 1 where the sphere is in the light */
  light: Uint8Array;
  width: number;
  height: number;
}

/** What is seen at every pixel. `scale` is pixels per Å, `middle` the pixel of the point 0, 0. */
export function cast(spheres: readonly Sphere[], width: number, height: number, scale: number, middle: readonly [number, number] = [width / 2, height / 2]): Cast {
  const owner = new Int32Array(width * height).fill(-1);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const light = new Uint8Array(width * height);
  spheres.forEach((s, k) => {
    const [cx, cy, r] = [middle[0] + s.x * scale, middle[1] - s.y * scale, s.r * scale];
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(height - 1, Math.floor(cy + r)); y++)
      for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(width - 1, Math.floor(cx + r)); x++) {
        const [dx, dy] = [(x - cx) / r, (y - cy) / r];
        const q = 1 - dx * dx - dy * dy;
        if (q <= 0) continue;
        const up = Math.sqrt(q);
        const z = s.z * scale + up * r;
        const at = y * width + x;
        if (z <= depth[at]) continue;
        depth[at] = z;
        owner[at] = k;
        light[at] = Number(-0.5 * dx - 0.62 * dy + 0.6 * up > 0.3);
      }
  });
  return { owner, depth, light, width, height };
}

/** A colour as one number, as an opaque pixel lies in memory (red first, little-endian). */
const pixel = (hex: string, dim = 1): number => {
  const [r, g, b] = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * dim));
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
};

/** The picture as RGBA. Without `ground` the paper shows through. `line` is the width of the ink in pixels. */
export function paint({ owner, depth, light, width, height }: Cast, spheres: readonly Sphere[], line: number, ground?: string): Uint8ClampedArray {
  const bytes = new Uint8ClampedArray(width * height * 4);
  const out = new Uint32Array(bytes.buffer);
  const lit = spheres.map((s) => pixel(s.fill));
  const shade = spheres.map((s) => pixel(s.fill, s.figure ? 0.82 : 0.95));
  const ink = spheres.map((s) => pixel(s.line));
  const back = ground ? pixel(ground) : 0;
  for (let at = 0; at < out.length; at++) {
    const mine = owner[at];
    out[at] = mine < 0 ? back : light[at] ? lit[mine] : shade[mine];
  }
  // a pen goes along every change from one shape to another; the line belongs to the nearer of the two and covers what is farther
  const pen = (wide: number) => {
    const reach = Math.floor(wide / 2);
    const dots: [number, number][] = [];
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (dx * dx + dy * dy <= (wide / 2) ** 2) dots.push([dx, dy]);
    return dots;
  };
  const [heavy, fine] = [pen(line), pen(Math.max(1, line / 2))];
  const inked = new Float32Array(width * height).fill(-Infinity);
  const draw = (x: number, y: number, a: number, b: number) => {
    const near = depth[a] >= depth[b] ? a : b;
    const z = depth[near];
    const colour = ink[owner[near]];
    const figure = (owner[a] >= 0 && spheres[owner[a]].figure) || (owner[b] >= 0 && spheres[owner[b]].figure);
    for (const [dx, dy] of figure ? heavy : fine) {
      const [u, v] = [x + dx, y + dy];
      if (u < 0 || v < 0 || u >= width || v >= height || z <= inked[v * width + u]) continue;
      inked[v * width + u] = z;
      out[v * width + u] = colour;
    }
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      if (x + 1 < width && owner[at] !== owner[at + 1]) draw(x, y, at, at + 1);
      if (y + 1 < height && owner[at] !== owner[at + width]) draw(x, y, at, at + width);
    }
  return bytes;
}

/** Where a name fits on what is seen of each of the first `count` spheres: the middle of the widest stretch that is `tall` pixels high, and its width; 0 where nothing is seen. */
export function seen({ owner, width, height }: Cast, count: number, tall: number): { x: number; y: number; wide: number }[] {
  const best = Array.from({ length: count }, () => ({ x: 0, y: 0, wide: 0 }));
  const rows = [0, 0.25, 0.5, 0.75, 1].map((part) => Math.round(part * (tall - 1)));
  const step = Math.max(1, Math.round(tall / 8));
  for (let top = 0; top + tall <= height; top += step)
    for (let x = 0; x < width; x++) {
      const k = owner[top * width + x];
      if (k < 0 || k >= count) continue;
      const from = x;
      const isMine = (at: number) => rows.every((down) => owner[(top + down) * width + at] === k);
      while (x < width && isMine(x)) x++;
      if (x - from > best[k].wide) best[k] = { x: (from + x - 1) / 2, y: top + (tall - 1) / 2, wide: x - from };
    }
  return best;
}
