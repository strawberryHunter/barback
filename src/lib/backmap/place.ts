/**
 * Puts atoms where beads are. Every molecule starts as pieces, one per bead, turned towards the neighbouring beads. Then
 * its distances and hands are put right, again and again, while the pieces are held at their beads and atoms that come too
 * close push each other away (position based dynamics: M. Müller et al., J. Vis. Commun. Image Represent. 2007, 18, 109).
 * Lengths are nm.
 */
import { fractional, lattice, minImage } from "./box";
import { distance, side, volume, type Molecule, type Shape } from "./shape";

/** The atoms of one bead with their share in its position; the shares add up to 1. */
export interface Bead {
  name: string;
  atoms: number[];
  shares: number[];
}

/** One kind of molecule: its atoms, what stays as it is, and its beads. */
export interface Kind {
  molecule: Molecule;
  shape: Shape;
  beads: Bead[];
}

/** One molecule of the system. */
export interface Copy {
  kind: Kind;
  /** nm, three numbers per bead, not cut by the edge of the box */
  beads: Float64Array;
}

export interface Placed {
  /** nm, three numbers per atom, molecule after molecule */
  positions: Float64Array;
  /** first atom of each molecule */
  first: Uint32Array;
}

/** Numbers between 0 and 1 that are the same in every run (mulberry32). */
export function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Vector = [number, number, number];
/** rows of a rotation */
type Rotation = [Vector, Vector, Vector];

const turn = (r: Rotation, v: ArrayLike<number>): Vector => [
  r[0][0] * v[0] + r[0][1] * v[1] + r[0][2] * v[2],
  r[1][0] * v[0] + r[1][1] * v[1] + r[1][2] * v[2],
  r[2][0] * v[0] + r[2][1] * v[1] + r[2][2] * v[2],
];
const times = (a: Rotation, b: Rotation): Rotation => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j])) as Rotation;

/** Rotation by `angle` about `axis`, which has length 1. */
export function about(axis: ArrayLike<number>, angle: number): Rotation {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [x, y, z] = [axis[0], axis[1], axis[2]];
  const k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

export function anyRotation(random: () => number): Rotation {
  // A random direction and a random angle are not uniform; three numbers after Shoemake are
  const [u, v, w] = [random(), 2 * Math.PI * random(), 2 * Math.PI * random()];
  const [a, b, c, d] = [Math.sqrt(1 - u) * Math.sin(v), Math.sqrt(1 - u) * Math.cos(v), Math.sqrt(u) * Math.sin(w), Math.sqrt(u) * Math.cos(w)];
  return [
    [1 - 2 * (b * b + c * c), 2 * (a * b - c * d), 2 * (a * c + b * d)],
    [2 * (a * b + c * d), 1 - 2 * (a * a + c * c), 2 * (b * c - a * d)],
    [2 * (a * c - b * d), 2 * (b * c + a * d), 1 - 2 * (a * a + b * b)],
  ];
}

/** Turns `from` as closely as possible onto `to`, starting at `start` (M. Müller et al., Motion in Games 2016). */
export function bestRotation(from: readonly Vector[], to: readonly Vector[], start: Rotation): Rotation {
  let r = start;
  for (let round = 0; round < 60; round++) {
    const push: Vector = [0, 0, 0];
    let hold = 1e-9;
    for (let k = 0; k < from.length; k++) {
      const [a, b, c] = turn(r, from[k]);
      const [x, y, z] = to[k];
      push[0] += b * z - c * y;
      push[1] += c * x - a * z;
      push[2] += a * y - b * x;
      hold += a * x + b * y + c * z;
    }
    const size = Math.hypot(...push);
    const angle = size / Math.abs(hold);
    if (angle < 1e-6) break;
    r = times(about(push.map((p) => p / size), Math.min(angle, 1)), r);
  }
  return r;
}

/** Radii of atoms that are not bonded, nm: A. Bondi, J. Phys. Chem. 1964, 68, 441; hydrogen after Rowland and Taylor 1996. */
export const RADIUS: Record<string, number> = { H: 0.11, C: 0.17, N: 0.155, O: 0.152, F: 0.147, P: 0.18, S: 0.18, Cl: 0.175, Br: 0.185, I: 0.198, Si: 0.21, Na: 0.12, K: 0.16, Ca: 0.12, Mg: 0.09 };
/** Two atoms may come this close, as a share of the sum of their radii, before they push each other away */
const TOUCH = 0.82;
/** nm between a hydrogen on N, O or S and an N or O: a hydrogen bond */
const HYDROGEN_BOND = 0.165;
const LONGEST_TOUCH = 0.34;

export interface Choices {
  seed?: number;
  /** how often all distances are put right once every molecule has its shape */
  rounds?: number;
  /** told now and then how much is done, from 0 to 1 */
  progress?: (done: number) => void;
}

/** What is left over in one molecule. */
export interface Strain {
  /** largest deviation of a kept distance, nm */
  distance: number;
  /** root mean square distance to the beads, nm */
  beads: number;
  /** centres with the wrong hand, and bonds that went from cis to trans or back */
  wrong: number;
}

/** A molecule is taken when no distance is off by more than this, nm; the minimization takes care of the rest. */
const GOOD = { distance: 0.02, beads: 0.025 };
/** Molecules that do not get there start anew this many times; the best start is kept. */
const TRIES = 12;
/** Two starts that end this close to each other, as a share, have found the best there is. */
const SAME = 0.1;

/** nm; the atoms of one molecule on its beads, as if it were alone. */
export function shapeAlone(copy: Copy, random: () => number): { positions: Float64Array; strain: Strain; tries: number } {
  const { kind } = copy;
  const ease = easeOf(kind);
  let best: { positions: Float64Array; strain: Strain } | null = null;
  const cost = ({ distance, beads, wrong }: Strain) => 10 * wrong + Math.max(distance, GOOD.distance) + Math.max(beads, GOOD.beads);
  for (let tries = 1; ; tries++) {
    const x = pieces(copy, random);
    const rounds = 90;
    for (let round = 0; round < rounds; round++) {
      if (round % 6 === 0 && round < 0.7 * rounds) rightHands(x, 0, kind.shape);
      settle(x, 0, copy, ease, round < 0.6 * rounds ? 0.6 : 0.25);
    }
    const strain = strainOf(x, 0, copy);
    const isSame = best !== null && strain.wrong === 0 && Math.abs(cost(strain) - cost(best.strain)) < SAME * cost(best.strain);
    if (!best || cost(strain) < cost(best.strain)) best = { positions: x, strain };
    if (tries === TRIES || isSame || (strain.wrong === 0 && strain.distance <= GOOD.distance && strain.beads <= GOOD.beads)) return { ...best, tries };
  }
}

export function strainOf(x: Float64Array, start: number, { kind, beads: wanted }: Copy): Strain {
  const { pairs, lengths, centres, volumes, stiff, cis } = kind.shape;
  const strain = { distance: 0, beads: 0, wrong: 0 };
  for (let k = 0; k < lengths.length; k++) strain.distance = Math.max(strain.distance, Math.abs(distance(x, start + pairs[2 * k], start + pairs[2 * k + 1]) - lengths[k]));
  let real = 0;
  kind.beads.forEach(({ atoms, shares }, b) => {
    // A bead without atoms, a virtual site, places nothing
    if (atoms.length === 0) return;
    real++;
    for (let axis = 0; axis < 3; axis++) strain.beads += (atoms.reduce((sum, a, k) => sum + shares[k] * x[3 * (start + a) + axis], 0) - wanted[3 * b + axis]) ** 2;
  });
  strain.beads = Math.sqrt(strain.beads / Math.max(1, real));
  for (let k = 0; k < volumes.length; k++) if (volume(x, start + centres[4 * k], start + centres[4 * k + 1], start + centres[4 * k + 2], start + centres[4 * k + 3]) * volumes[k] <= 0) strain.wrong++;
  for (let k = 0; k < cis.length; k++) if (side(x, start + stiff[4 * k], start + stiff[4 * k + 1], start + stiff[4 * k + 2], start + stiff[4 * k + 3]) * cis[k] <= 0) strain.wrong++;
  return strain;
}

/** Light atoms give way first. */
const easeOf = ({ molecule }: Kind) => Float64Array.from(molecule.atoms, ({ element }) => (element === "H" ? 1 : 0.35));

export function place(copies: readonly Copy[], box: readonly number[], { seed = 1, rounds = 120, progress }: Choices = {}): Placed {
  const lat = lattice(box);
  const first = new Uint32Array(copies.length + 1);
  copies.forEach((copy, m) => (first[m + 1] = first[m] + copy.kind.molecule.atoms.length));
  const count = first[copies.length];
  const x = new Float64Array(3 * count);
  const random = dice(seed);
  // Half of the time goes into the shapes, half into putting the molecules next to each other
  const often = Math.max(1, Math.ceil(copies.length / 50));
  copies.forEach((copy, m) => {
    x.set(shapeAlone(copy, random).positions, 3 * first[m]);
    if (m % often === 0) progress?.((0.5 * m) / copies.length);
  });

  const owner = new Uint32Array(count);
  const radius = new Float64Array(count);
  /** 1 for a hydrogen that can make a hydrogen bond, 2 for an atom that can take one */
  const polar = new Uint8Array(count);
  const kinds = new Map<Kind, { ease: Float64Array; radius: Float64Array; polar: Uint8Array }>();
  copies.forEach(({ kind }, m) => {
    let known = kinds.get(kind);
    if (!known) {
      const { atoms, bonds } = kind.molecule;
      const partner = new Map(bonds.flatMap(([i, j]) => [[i, j], [j, i]] as [number, number][]));
      known = {
        ease: easeOf(kind),
        radius: Float64Array.from(atoms, ({ element, name }) => RADIUS[element] ?? fail(`${kind.molecule.name}: no radius for ${element} (atom ${name}).`)),
        polar: Uint8Array.from(atoms, ({ element }, i) => (element === "H" ? (partner.has(i) && "NOS".includes(atoms[partner.get(i)!].element) ? 1 : 0) : "NO".includes(element) ? 2 : 0)),
      };
      kinds.set(kind, known);
    }
    radius.set(known.radius, first[m]);
    polar.set(known.polar, first[m]);
    owner.fill(m, first[m], first[m + 1]);
  });
  const ease = Float64Array.from({ length: count }, (_, i) => kinds.get(copies[owner[i]].kind)!.ease[i - first[owner[i]]]);

  let close: Uint32Array = new Uint32Array(0);
  for (let round = 0; round < rounds; round++) {
    const done = round / rounds;
    progress?.(0.5 + 0.5 * done);
    // The atoms grow to their size, so that molecules which overlap can still slide past each other
    const size = Math.min(1, 0.4 + done);
    if (round % 10 === 0) close = closePairs(x, box, owner, first, copies);
    for (let k = 0; k < close.length; k += 2) {
      const [i, j] = [close[k], close[k + 1]];
      const least = size * (polar[i] + polar[j] === 3 && polar[i] !== polar[j] ? HYDROGEN_BOND : TOUCH * (radius[i] + radius[j]));
      const [dx, dy, dz] = minImage(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2], lat);
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= least * least || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const push = (0.5 * (least - d)) / (d * (ease[i] + ease[j]));
      shift(x, i, push * ease[i], dx, dy, dz);
      shift(x, j, -push * ease[j], dx, dy, dz);
    }
    // At the end only the distances count, so that no bond stays stretched towards a bead
    const hold = Math.max(0, 0.4 - 0.45 * done);
    copies.forEach((copy, m) => {
      if (round % 10 === 5) rightHands(x, first[m], copy.kind.shape);
      settle(x, first[m], copy, ease.subarray(first[m], first[m + 1]), hold);
    });
  }
  return { positions: x, first };
}

/** Re-place selected molecules with fresh seeds and run short relaxation to resolve ring threading without disturbing chirality. */
export function reseedMolecules(copies: readonly Copy[], placed: Placed, box: readonly number[], badIndices: readonly number[], seed: number): Placed {
  const lat = lattice(box);
  const { first } = placed;
  const count = first[copies.length];
  const x = new Float64Array(placed.positions);
  for (const m of badIndices) {
    const fresh = shapeAlone(copies[m], dice((seed + m * 7919) >>> 0));
    x.set(fresh.positions, 3 * first[m]);
  }
  const owner = new Uint32Array(count);
  const radius = new Float64Array(count);
  const polar = new Uint8Array(count);
  const kinds = new Map<Kind, { ease: Float64Array; radius: Float64Array; polar: Uint8Array }>();
  copies.forEach(({ kind }, m) => {
    let known = kinds.get(kind);
    if (!known) {
      const { atoms, bonds } = kind.molecule;
      const partner = new Map(bonds.flatMap(([i, j]) => [[i, j], [j, i]] as [number, number][]));
      known = {
        ease: easeOf(kind),
        radius: Float64Array.from(atoms, ({ element, name }) => RADIUS[element] ?? fail(`${kind.molecule.name}: no radius for ${element} (atom ${name}).`)),
        polar: Uint8Array.from(atoms, ({ element }, i) => (element === "H" ? (partner.has(i) && "NOS".includes(atoms[partner.get(i)!].element) ? 1 : 0) : "NO".includes(element) ? 2 : 0)),
      };
      kinds.set(kind, known);
    }
    radius.set(known.radius, first[m]);
    polar.set(known.polar, first[m]);
    owner.fill(m, first[m], first[m + 1]);
  });
  const ease = Float64Array.from({ length: count }, (_, i) => kinds.get(copies[owner[i]].kind)!.ease[i - first[owner[i]]]);
  let close: Uint32Array = new Uint32Array(0);
  const rounds = 30;
  for (let round = 0; round < rounds; round++) {
    if (round % 10 === 0) close = closePairs(x, box, owner, first, copies);
    for (let k = 0; k < close.length; k += 2) {
      const [i, j] = [close[k], close[k + 1]];
      const least = polar[i] + polar[j] === 3 && polar[i] !== polar[j] ? HYDROGEN_BOND : TOUCH * (radius[i] + radius[j]);
      const [dx, dy, dz] = minImage(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2], lat);
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= least * least || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const push = (0.5 * (least - d)) / (d * (ease[i] + ease[j]));
      shift(x, i, push * ease[i], dx, dy, dz);
      shift(x, j, -push * ease[j], dx, dy, dz);
    }
    const hold = Math.max(0, 0.25 * (1 - round / rounds));
    copies.forEach((copy, m) => {
      if (round % 10 === 5) rightHands(x, first[m], copy.kind.shape);
      settle(x, first[m], copy, ease.subarray(first[m], first[m + 1]), hold);
    });
  }
  return { positions: x, first };
}

const fail = (why: string): never => {
  throw new Error(why);
};

function shift(x: Float64Array, i: number, by: number, dx: number, dy: number, dz: number): void {
  x[3 * i] += by * dx;
  x[3 * i + 1] += by * dy;
  x[3 * i + 2] += by * dz;
}

/** Turns every centre with the wrong hand into its mirror image. */
export function rightHands(x: Float64Array, start: number, { centres, volumes, flips }: Shape): number {
  let turned = 0;
  for (let k = 0; k < volumes.length; k++) {
    const flip = flips[k];
    if (!flip || volume(x, start + centres[4 * k], start + centres[4 * k + 1], start + centres[4 * k + 2], start + centres[4 * k + 3]) * volumes[k] > 0) continue;
    turned++;
    if ("swap" in flip) {
      const [i, j] = flip.swap.map((a) => 3 * (start + a));
      for (let axis = 0; axis < 3; axis++) [x[i + axis], x[j + axis]] = [x[j + axis], x[i + axis]];
      continue;
    }
    const [a, b, c] = flip.plane.map((p) => 3 * (start + p));
    const [ux, uy, uz] = [x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]];
    const [vx, vy, vz] = [x[c] - x[a], x[c + 1] - x[a + 1], x[c + 2] - x[a + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const size = nx * nx + ny * ny + nz * nz;
    if (size < 1e-14) continue;
    for (const atom of flip.mirror) {
      const i = 3 * (start + atom);
      const off = (2 * ((x[i] - x[a]) * nx + (x[i + 1] - x[a + 1]) * ny + (x[i + 2] - x[a + 2]) * nz)) / size;
      x[i] -= off * nx;
      x[i + 1] -= off * ny;
      x[i + 2] -= off * nz;
    }
  }
  return turned;
}

/** One round for one molecule: to its beads, then its hands, then its distances. */
function settle(x: Float64Array, start: number, { kind, beads: wanted }: Copy, ease: Float64Array, hold: number): void {
  const { pairs, lengths, centres, volumes } = kind.shape;
  kind.beads.forEach(({ atoms, shares }, b) => {
    if (atoms.length === 0) return;
    for (let axis = 0; axis < 3; axis++) {
      let [middle, weight] = [0, 0];
      for (let k = 0; k < atoms.length; k++) {
        middle += shares[k] * x[3 * (start + atoms[k]) + axis];
        weight += shares[k] * shares[k];
      }
      const push = (hold * (wanted[3 * b + axis] - middle)) / weight;
      for (let k = 0; k < atoms.length; k++) x[3 * (start + atoms[k]) + axis] += push * shares[k];
    }
  });
  for (let k = 0; k < volumes.length; k++) {
    const [o, a, b, c] = [start + centres[4 * k], start + centres[4 * k + 1], start + centres[4 * k + 2], start + centres[4 * k + 3]];
    const [ux, uy, uz] = [x[3 * a] - x[3 * o], x[3 * a + 1] - x[3 * o + 1], x[3 * a + 2] - x[3 * o + 2]];
    const [vx, vy, vz] = [x[3 * b] - x[3 * o], x[3 * b + 1] - x[3 * o + 1], x[3 * b + 2] - x[3 * o + 2]];
    const [wx, wy, wz] = [x[3 * c] - x[3 * o], x[3 * c + 1] - x[3 * o + 1], x[3 * c + 2] - x[3 * o + 2]];
    // The volume changes with each atom as the cross product of the two others
    const [ax, ay, az] = [vy * wz - vz * wy, vz * wx - vx * wz, vx * wy - vy * wx];
    const off = volumes[k] - (ux * ax + uy * ay + uz * az);
    if (Math.abs(off) < 0.1 * Math.abs(volumes[k])) continue;
    const [bx, by, bz] = [wy * uz - wz * uy, wz * ux - wx * uz, wx * uy - wy * ux];
    const [cx, cy, cz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const [ox, oy, oz] = [-(ax + bx + cx), -(ay + by + cy), -(az + bz + cz)];
    const push = (0.5 * off) / (1e-12 + ease[o - start] * (ox * ox + oy * oy + oz * oz) + ease[a - start] * (ax * ax + ay * ay + az * az) + ease[b - start] * (bx * bx + by * by + bz * bz) + ease[c - start] * (cx * cx + cy * cy + cz * cz));
    shift(x, o, push * ease[o - start], ox, oy, oz);
    shift(x, a, push * ease[a - start], ax, ay, az);
    shift(x, b, push * ease[b - start], bx, by, bz);
    shift(x, c, push * ease[c - start], cx, cy, cz);
  }
  for (let again = 0; again < 2; again++) {
    for (let k = 0; k < lengths.length; k++) {
      const [i, j] = [start + pairs[2 * k], start + pairs[2 * k + 1]];
      const [dx, dy, dz] = [x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2]];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-9) continue;
      const push = (lengths[k] - d) / (d * (ease[i - start] + ease[j - start]));
      shift(x, i, push * ease[i - start], dx, dy, dz);
      shift(x, j, -push * ease[j - start], dx, dy, dz);
    }
  }
}

/** Pairs of atoms that may touch within the next rounds and are more than three bonds apart. */
export function closePairs(x: Float64Array, box: readonly number[], owner: Uint32Array, first: Uint32Array, copies: readonly Copy[]): Uint32Array {
  const lat = lattice(box);
  const reach = LONGEST_TOUCH + 0.06;
  const cells = lat.heights.map((h) => Math.max(1, Math.floor(h / reach)));
  const total = cells[0] * cells[1] * cells[2];
  const count = owner.length;
  const cellOf = new Uint32Array(count);
  const starts = new Uint32Array(total + 1);
  for (let i = 0; i < count; i++) {
    const [fx, fy, fz] = fractional(x[3 * i], x[3 * i + 1], x[3 * i + 2], lat);
    const c0 = Math.min(cells[0] - 1, Math.floor(fx * cells[0]));
    const c1 = Math.min(cells[1] - 1, Math.floor(fy * cells[1]));
    const c2 = Math.min(cells[2] - 1, Math.floor(fz * cells[2]));
    cellOf[i] = (c0 * cells[1] + c1) * cells[2] + c2;
    starts[cellOf[i] + 1]++;
  }
  for (let c = 0; c < total; c++) starts[c + 1] += starts[c];
  const fill = starts.slice(0, total);
  const sorted = new Uint32Array(count);
  for (let i = 0; i < count; i++) sorted[fill[cellOf[i]]++] = i;

  let found = new Uint32Array(64 * count + 64);
  let size = 0;
  const steps = (axis: number, c: number) => [...new Set([c, (c + 1) % cells[axis], (c + cells[axis] - 1) % cells[axis]])];
  for (let cx = 0; cx < cells[0]; cx++) for (let cy = 0; cy < cells[1]; cy++) for (let cz = 0; cz < cells[2]; cz++) {
    const here = (cx * cells[1] + cy) * cells[2] + cz;
    if (starts[here] === starts[here + 1]) continue;
    for (const nx of steps(0, cx)) for (const ny of steps(1, cy)) for (const nz of steps(2, cz)) {
      const there = (nx * cells[1] + ny) * cells[2] + nz;
      if (there < here) continue;
      for (let p = starts[here]; p < starts[here + 1]; p++) {
        const i = sorted[p];
        for (let q = there === here ? p + 1 : starts[there]; q < starts[there + 1]; q++) {
          const j = sorted[q];
          const [dx, dy, dz] = minImage(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2], lat);
          if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
          if (owner[i] === owner[j] && copies[owner[i]].kind.shape.near[i - first[owner[i]]].includes(j - first[owner[i]])) continue;
          if (size + 2 > found.length) {
            const larger = new Uint32Array(2 * found.length);
            larger.set(found);
            found = larger;
          }
          found[size++] = i;
          found[size++] = j;
        }
      }
    }
  }
  return found.subarray(0, size);
}

/** Beads of a molecule that share an atom or are joined by a bond between their atoms. */
export function joined({ molecule, beads }: Kind): number[][] {
  const beadsOf: number[][] = molecule.atoms.map(() => []);
  beads.forEach(({ atoms }, b) => atoms.forEach((a) => beadsOf[a].push(b)));
  const next = beads.map(() => new Set<number>());
  const link = (a: number, b: number) => {
    if (a === b) return;
    next[a].add(b);
    next[b].add(a);
  };
  for (const [i, j] of molecule.bonds) for (const a of beadsOf[i]) for (const b of beadsOf[j]) link(a, b);
  return next.map((set) => [...set]);
}

const links = new WeakMap<Kind, number[][]>();

/** Where the atoms of a molecule start: every bead's atoms as in the given structure, turned towards the neighbouring beads. */
function pieces({ kind, beads: wanted }: Copy, random: () => number): Float64Array {
  const { molecule, beads } = kind;
  const given = molecule.positions;
  const atoms = molecule.atoms.length;
  if (!links.has(kind)) links.set(kind, joined(kind));
  const next = links.get(kind)!;
  const middle = beads.map(({ atoms, shares }) => [0, 1, 2].map((axis) => atoms.reduce((sum, a, k) => sum + shares[k] * given[3 * a + axis], 0)) as Vector);
  const target = beads.map((_, b) => [wanted[3 * b], wanted[3 * b + 1], wanted[3 * b + 2]] as Vector);
  const between = (from: Vector, to: Vector): Vector => [to[0] - from[0], to[1] - from[1], to[2] - from[2]];

  const x = new Float64Array(3 * atoms);
  const placed = new Float64Array(atoms);
  const isDone = beads.map(() => false);
  const order: number[] = [];
  for (let start = 0; start < beads.length; start++) {
    if (isDone[start]) continue;
    const queue = [start];
    isDone[start] = true;
    for (let k = 0; k < queue.length; k++) for (const b of next[queue[k]]) if (!isDone[b]) {
      isDone[b] = true;
      queue.push(b);
    }
    order.push(...queue);
  }
  for (const b of order) {
    const from = next[b].map((c) => between(middle[b], middle[c]));
    const to = next[b].map((c) => between(target[b], target[c]));
    const base = next[b].length > 0 ? bestRotation(from, to, anyRotation(random)) : anyRotation(random);
    // What is left free is the turn about the line to the neighbours: the one that fits best to what is already there
    const axis = to.reduce<Vector>((sum, v) => (sum[0] * v[0] + sum[1] * v[1] + sum[2] * v[2] < 0 ? [sum[0] - v[0], sum[1] - v[1], sum[2] - v[2]] : [sum[0] + v[0], sum[1] + v[1], sum[2] + v[2]]), [0, 0, 0]);
    const long = Math.hypot(...axis);
    let best = { off: Infinity, at: [] as Vector[] };
    for (let step = 0; step < (long > 0 && next[b].length <= 2 ? 24 : 1); step++) {
      const r = step === 0 ? base : times(about(axis.map((v) => v / long), (step * Math.PI) / 12), base);
      const at = beads[b].atoms.map((a) => {
        const [dx, dy, dz] = turn(r, [given[3 * a] - middle[b][0], given[3 * a + 1] - middle[b][1], given[3 * a + 2] - middle[b][2]]);
        return [target[b][0] + dx, target[b][1] + dy, target[b][2] + dz] as Vector;
      });
      const place = new Map(beads[b].atoms.map((a, k) => [a, k]));
      let off = 0;
      for (const [i, j] of molecule.bonds) {
        for (const [here, there] of [[i, j], [j, i]]) {
          if (!place.has(here) || placed[there] === 0 || place.has(there)) continue;
          const v = at[place.get(here)!];
          const gap = Math.hypot(v[0] - x[3 * there] / placed[there], v[1] - x[3 * there + 1] / placed[there], v[2] - x[3 * there + 2] / placed[there]);
          off += (gap - 0.15) ** 2;
        }
      }
      if (off < best.off) best = { off, at };
    }
    beads[b].atoms.forEach((a, k) => {
      placed[a]++;
      for (let axis = 0; axis < 3; axis++) x[3 * a + axis] += best.at[k][axis];
    });
  }
  for (let a = 0; a < atoms; a++) for (let axis = 0; axis < 3; axis++) x[3 * a + axis] /= placed[a];
  const lost = placed.findIndex((n) => n === 0);
  if (lost >= 0) throw new Error(`${molecule.name}: atom ${molecule.atoms[lost].name} belongs to no bead.`);
  return x;
}
