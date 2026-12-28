/** Numbers that say how good the atoms are: how far from the beads, which hands turned over, what runs through a ring. Lengths are nm. */
import { closePairs, type Copy, type Placed } from "./place";
import { distance, neighbours, side, volume, type Molecule, type Pair } from "./shape";

export interface Report {
  /** root mean square and largest distance between a bead and the middle of its atoms, nm */
  beads: { mean: number; most: number; count: number };
  /** root mean square and largest deviation of a bond length from the given structure, nm */
  bonds: { mean: number; most: number; count: number };
  /** centres with four different neighbours, and how many of them have the wrong hand */
  hands: { count: number; wrong: number };
  /** bonds that cannot turn, as four atoms each, and how many of them went from cis to trans or back */
  doubles: { count: number; wrong: number };
  /** bonds that run through a ring */
  threaded: { rings: number; bonds: number };
  /** nm between the two closest atoms that are more than three bonds apart, and which they are; null when all are 0.4 nm apart or more */
  closest: { distance: number; atoms: [number, number] } | null;
}

/** Centres whose four neighbours all differ, so that R and S are two molecules. Atoms are told apart by their surroundings. */
export function stereocentres({ atoms, bonds }: Pick<Molecule, "atoms" | "bonds">): number[] {
  const next = neighbours(atoms.length, bonds);
  let label = atoms.map(({ element }) => element);
  let kinds = new Set(label).size;
  for (;;) {
    const names = new Map<string, string>();
    label = label.map((own, i) => {
      const key = `${own}(${next[i].map((k) => label[k]).sort().join(",")})`;
      if (!names.has(key)) names.set(key, String(names.size));
      return names.get(key)!;
    });
    if (names.size === kinds) break;
    kinds = names.size;
  }
  return next.flatMap((around, i) => (around.length === 4 && new Set(around.map((k) => label[k])).size === 4 ? [i] : []));
}

const wrapped = (d: number, side: number) => d - side * Math.round(d / side);

export function check(copies: readonly Copy[], { positions, first }: Placed, box: readonly [number, number, number]): Report {
  const [beads, bonds] = [new Spread(), new Spread()];
  const hands = { count: 0, wrong: 0 };
  const doubles = { count: 0, wrong: 0 };
  const known = new Map<unknown, Set<number>>();
  copies.forEach(({ kind, beads: wanted }, m) => {
    const x = positions.subarray(3 * first[m], 3 * first[m + 1]);
    kind.beads.forEach(({ atoms, shares }, b) => {
      // A bead without atoms, a virtual site, places nothing
      if (atoms.length === 0) return;
      const off = [0, 1, 2].map((axis) => atoms.reduce((sum, a, k) => sum + shares[k] * x[3 * a + axis], 0) - wanted[3 * b + axis]);
      beads.add(Math.hypot(...off));
    });
    kind.molecule.bonds.forEach(([i, j], k) => bonds.add(Math.abs(distance(x, i, j) - kind.shape.lengths[k])));
    const { centres, volumes, stiff, cis } = kind.shape;
    if (!known.has(kind)) known.set(kind, new Set(stereocentres(kind.molecule)));
    const real = known.get(kind)!;
    for (let k = 0; k < volumes.length; k++) {
      if (!real.has(centres[4 * k])) continue;
      hands.count++;
      if (volume(x, centres[4 * k], centres[4 * k + 1], centres[4 * k + 2], centres[4 * k + 3]) * volumes[k] <= 0) hands.wrong++;
    }
    for (let k = 0; k < stiff.length; k += 4) {
      const [a, b, c, d] = stiff.subarray(k, k + 4);
      doubles.count++;
      if (side(x, a, b, c, d) * cis[k / 4] <= 0) doubles.wrong++;
    }
  });
  return { beads: beads.result(), bonds: bonds.result(), hands, doubles, threaded: threaded(copies, { positions, first }, box), closest: closest(copies, { positions, first }, box) };
}

/** The two closest atoms that are in different molecules or more than three bonds apart. */
export function closest(copies: readonly Copy[], { positions: x, first }: Placed, box: readonly [number, number, number]): Report["closest"] {
  const owner = new Uint32Array(first[copies.length]);
  copies.forEach((_, m) => owner.fill(m, first[m], first[m + 1]));
  const pairs = closePairs(x, box, owner, first, copies);
  let best: Report["closest"] = null;
  for (let k = 0; k < pairs.length; k += 2) {
    const [i, j] = [pairs[k], pairs[k + 1]];
    const distance = Math.hypot(...[0, 1, 2].map((axis) => wrapped(x[3 * i + axis] - x[3 * j + axis], box[axis])));
    if (!best || distance < best.distance) best = { distance, atoms: [i, j] };
  }
  return best;
}

class Spread {
  private squares = 0;
  private most = 0;
  private count = 0;
  add(value: number): void {
    this.squares += value * value;
    this.most = Math.max(this.most, value);
    this.count++;
  }
  result() {
    return { mean: Math.sqrt(this.squares / Math.max(1, this.count)), most: this.most, count: this.count };
  }
}

/** Counts bonds that pass through a ring they do not belong to. */
export function threaded(copies: readonly Copy[], { positions: x, first }: Placed, box: readonly [number, number, number]): Report["threaded"] {
  const rings = copies.flatMap(({ kind }, m) => kind.shape.rings.map((ring) => ring.map((a) => first[m] + a)));
  if (rings.length === 0) return { rings: 0, bonds: 0 };
  // Bonds by the cell their middle is in
  const size = 0.5;
  const cells = box.map((length) => Math.max(1, Math.floor(length / size)));
  const cellOf = (p: readonly number[]) => p.map((v, axis) => Math.min(cells[axis] - 1, Math.floor((v / box[axis] - Math.floor(v / box[axis])) * cells[axis])));
  const inCell = new Map<number, Pair[]>();
  const key = (c: readonly number[]) => (c[0] * cells[1] + c[1]) * cells[2] + c[2];
  copies.forEach(({ kind }, m) => {
    for (const [i, j] of kind.molecule.bonds) {
      const pair: Pair = [first[m] + i, first[m] + j];
      const at = key(cellOf([0, 1, 2].map((axis) => (x[3 * pair[0] + axis] + x[3 * pair[1] + axis]) / 2)));
      if (!inCell.has(at)) inCell.set(at, []);
      inCell.get(at)!.push(pair);
    }
  });
  let count = 0;
  for (const ring of rings) {
    const own = new Set(ring);
    const middle = [0, 1, 2].map((axis) => ring.reduce((sum, a) => sum + x[3 * a + axis], 0) / ring.length);
    const [cx, cy, cz] = cellOf(middle);
    const seen = new Set<number>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const at = key([(cx + a + cells[0]) % cells[0], (cy + b + cells[1]) % cells[1], (cz + c + cells[2]) % cells[2]]);
      if (seen.has(at)) continue;
      seen.add(at);
      for (const [i, j] of inCell.get(at) ?? []) {
        if (own.has(i) || own.has(j)) continue;
        const near = (k: number) => [0, 1, 2].map((axis) => wrapped(x[3 * k + axis] - middle[axis], box[axis]));
        if (passes(near(i), near(j), ring.map((k) => near(k)))) count++;
      }
    }
  }
  return { rings: rings.length, bonds: count };
}

/** Whether the line from p to q crosses the ring; everything is seen from the middle of the ring. */
export function passes(p: readonly number[], q: readonly number[], ring: readonly (readonly number[])[]): boolean {
  const along = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  for (let k = 0; k < ring.length; k++) {
    // The triangle between the middle and two atoms of the ring (T. Möller and B. Trumbore, J. Graph. Tools 1997, 2, 21)
    const [e, f] = [ring[k], ring[(k + 1) % ring.length]];
    const h = [along[1] * f[2] - along[2] * f[1], along[2] * f[0] - along[0] * f[2], along[0] * f[1] - along[1] * f[0]];
    const det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const u = (p[0] * h[0] + p[1] * h[1] + p[2] * h[2]) / det;
    const g = [p[1] * e[2] - p[2] * e[1], p[2] * e[0] - p[0] * e[2], p[0] * e[1] - p[1] * e[0]];
    const v = (along[0] * g[0] + along[1] * g[1] + along[2] * g[2]) / det;
    const t = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1) return true;
  }
  return false;
}
