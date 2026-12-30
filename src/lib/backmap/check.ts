/** Numbers that say how good the atoms are: how far from the beads, which hands turned over, what runs through a ring. Lengths are nm. */
import { fractional, lattice, minImage } from "./box";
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

/**
 * The limits a number is judged by, nm. They are Barback's own and say when to look, not that a structure is right:
 * a bead of Martini 3 is about 0.4 nm across, a bond is about 0.1 nm long, and atoms closer than 0.1 nm push each
 * other apart so hard that a minimization may not get away from it.
 */
export const LIMITS = { beadOff: 0.05, bondOff: 0.01, closest: 0.1 };

/** What the checks found for every molecule on its own, in the order of the copies. Lengths are nm. */
export interface Each {
  /** the squared distances between its beads and the middle of their atoms summed up, the largest distance, and how many beads */
  beadSquares: Float64Array;
  beadMost: Float64Array;
  beadCount: Uint32Array;
  /** the same for the deviations of its bond lengths from the given structure */
  bondSquares: Float64Array;
  bondMost: Float64Array;
  bondCount: Uint32Array;
  /** its centres with four different neighbours, and those with the wrong hand */
  handCount: Uint32Array;
  handWrong: Uint32Array;
  /** its bonds that cannot turn, and those that went from cis to trans or back */
  doubleCount: Uint32Array;
  doubleWrong: Uint32Array;
  /** its rings, and the bonds through a ring that it has a part in, as the ring or as the bond */
  ringCount: Uint32Array;
  threaded: Uint32Array;
  /** to the closest atom that is in another molecule or more than three bonds away; Infinity when none is nearer than 0.4 nm */
  closest: Float64Array;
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

/** The checks of the whole system. */
export function check(copies: readonly Copy[], placed: Placed, box: readonly number[]): Report {
  return inspect(copies, placed, box).report;
}

/** The checks of the whole system, and what they found for every molecule on its own. */
export function inspect(copies: readonly Copy[], { positions, first }: Placed, box: readonly number[]): { report: Report; each: Each } {
  const n = copies.length;
  const each: Each = {
    beadSquares: new Float64Array(n),
    beadMost: new Float64Array(n),
    beadCount: new Uint32Array(n),
    bondSquares: new Float64Array(n),
    bondMost: new Float64Array(n),
    bondCount: new Uint32Array(n),
    handCount: new Uint32Array(n),
    handWrong: new Uint32Array(n),
    doubleCount: new Uint32Array(n),
    doubleWrong: new Uint32Array(n),
    ringCount: new Uint32Array(n),
    threaded: new Uint32Array(n),
    closest: new Float64Array(n).fill(Infinity),
  };
  const [beads, bonds] = [new Spread(), new Spread()];
  const hands = { count: 0, wrong: 0 };
  const doubles = { count: 0, wrong: 0 };
  const known = new Map<unknown, Set<number>>();
  copies.forEach(({ kind, beads: wanted }, m) => {
    const x = positions.subarray(3 * first[m], 3 * first[m + 1]);
    kind.beads.forEach(({ atoms, shares }, b) => {
      // A bead without atoms, a virtual site, places nothing
      if (atoms.length === 0) return;
      const off = Math.hypot(...[0, 1, 2].map((axis) => atoms.reduce((sum, a, k) => sum + shares[k] * x[3 * a + axis], 0) - wanted[3 * b + axis]));
      beads.add(off);
      each.beadSquares[m] += off * off;
      each.beadMost[m] = Math.max(each.beadMost[m], off);
      each.beadCount[m]++;
    });
    kind.molecule.bonds.forEach(([i, j], k) => {
      const off = Math.abs(distance(x, i, j) - kind.shape.lengths[k]);
      bonds.add(off);
      each.bondSquares[m] += off * off;
      each.bondMost[m] = Math.max(each.bondMost[m], off);
      each.bondCount[m]++;
    });
    const { centres, volumes, stiff, cis, rings } = kind.shape;
    each.ringCount[m] = rings.length;
    if (!known.has(kind)) known.set(kind, new Set(stereocentres(kind.molecule)));
    const real = known.get(kind)!;
    for (let k = 0; k < volumes.length; k++) {
      if (!real.has(centres[4 * k])) continue;
      each.handCount[m]++;
      if (volume(x, centres[4 * k], centres[4 * k + 1], centres[4 * k + 2], centres[4 * k + 3]) * volumes[k] <= 0) each.handWrong[m]++;
    }
    for (let k = 0; k < stiff.length; k += 4) {
      const [a, b, c, d] = stiff.subarray(k, k + 4);
      each.doubleCount[m]++;
      if (side(x, a, b, c, d) * cis[k / 4] <= 0) each.doubleWrong[m]++;
    }
    hands.count += each.handCount[m];
    hands.wrong += each.handWrong[m];
    doubles.count += each.doubleCount[m];
    doubles.wrong += each.doubleWrong[m];
  });
  const report: Report = { beads: beads.result(), bonds: bonds.result(), hands, doubles, threaded: threaded(copies, { positions, first }, box, each.threaded), closest: closest(copies, { positions, first }, box, each.closest) };
  return { report, each };
}

/** Which molecule every atom belongs to. */
function ownerOf(copies: readonly Copy[], first: Uint32Array): Uint32Array {
  const owner = new Uint32Array(first[copies.length]);
  copies.forEach((_, m) => owner.fill(m, first[m], first[m + 1]));
  return owner;
}

/**
 * The two closest atoms that are in different molecules or more than three bonds apart. `nearest`, when given, takes
 * the same for every molecule: the distance from one of its atoms to the closest such atom, nm.
 */
export function closest(copies: readonly Copy[], { positions: x, first }: Placed, box: readonly number[], nearest?: Float64Array): Report["closest"] {
  const lat = lattice(box);
  const owner = ownerOf(copies, first);
  const pairs = closePairs(x, box, owner, first, copies);
  let best: Report["closest"] = null;
  for (let k = 0; k < pairs.length; k += 2) {
    const [i, j] = [pairs[k], pairs[k + 1]];
    const [dx, dy, dz] = minImage(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2], lat);
    const distance = Math.hypot(dx, dy, dz);
    if (!best || distance < best.distance) best = { distance, atoms: [i, j] };
    if (nearest) for (const m of [owner[i], owner[j]]) nearest[m] = Math.min(nearest[m], distance);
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

/**
 * Counts bonds that pass through a ring they do not belong to. `part`, when given, takes for every molecule the bonds
 * through a ring that it has a part in: as the molecule of the ring, or as the molecule of the bond.
 */
export function threaded(copies: readonly Copy[], { positions: x, first }: Placed, box: readonly number[], part?: Uint32Array): Report["threaded"] {
  const rings = copies.flatMap(({ kind }, m) => kind.shape.rings.map((ring) => ring.map((a) => first[m] + a)));
  if (rings.length === 0) return { rings: 0, bonds: 0 };
  const lat = lattice(box);
  const ringOwner = copies.flatMap(({ kind }, m) => kind.shape.rings.map(() => m));
  const owner = part ? ownerOf(copies, first) : null;
  // Bonds by the cell their middle is in
  const size = 0.5;
  const cells = lat.heights.map((h) => Math.max(1, Math.floor(h / size)));
  const cellOf = (p: readonly number[]) => {
    const f = fractional(p[0], p[1], p[2], lat);
    return f.map((v, axis) => Math.min(cells[axis] - 1, Math.floor(v * cells[axis])));
  };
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
  for (const [r, ring] of rings.entries()) {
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
        const near = (k: number) => minImage(x[3 * k] - middle[0], x[3 * k + 1] - middle[1], x[3 * k + 2] - middle[2], lat);
        if (!passes(near(i), near(j), ring.map((k) => near(k)))) continue;
        count++;
        if (part && owner) {
          part[ringOwner[r]]++;
          // A chain that runs through a ring of its own is one molecule, counted once
          if (owner[i] !== ringOwner[r]) part[owner[i]]++;
        }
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

/** One molecule of the system for the list by molecule: what it is called and where it is in atoms.gro. */
export interface Member {
  /** what [ molecules ] calls it, and how many of those it holds: four waters in one W bead */
  name: string;
  holds: number;
  /** its first atom in atoms.gro, counted from 1, and its first and last residue as that file counts them */
  atom: number;
  residues: [number, number];
}

/** The checks of all molecules of one name. Lengths are nm. */
export interface KindChecks {
  name: string;
  /** how many there are, as [ molecules ] counts them */
  molecules: number;
  beads: Report["beads"];
  bonds: Report["bonds"];
  hands: Report["hands"];
  doubles: Report["doubles"];
  /** their rings, and how many of the molecules have a part in a bond through a ring */
  threaded: { rings: number; molecules: number };
  /** from one of their atoms to the closest atom of another molecule or more than three bonds away; null when none is nearer than 0.4 nm */
  closest: number | null;
  /** how many of them need a look */
  flagged: number;
}

/** A molecule that is over a limit, with only the numbers that are. Lengths are nm. */
export interface Flagged {
  /** which molecule of the bead structure, counted from 0: the picture knows it by this */
  molecule: number;
  name: string;
  /** which one of its name in atoms.gro, counted from 1, and how many molecules of that name it holds */
  number: number;
  holds: number;
  atom: number;
  residues: [number, number];
  /** root mean square distance of its beads from the middle of their atoms, when over LIMITS.beadOff */
  beads?: number;
  /** root mean square deviation of its bond lengths, when over LIMITS.bondOff */
  bonds?: number;
  /** centres with the wrong hand, bonds that turned over, bonds through a ring it has a part in: when not 0 */
  hands?: number;
  doubles?: number;
  threaded?: number;
  /** distance to the closest atom, when under LIMITS.closest */
  closest?: number;
}

export interface Breakdown {
  /** one row for each name, in the order of atoms.gro */
  kinds: KindChecks[];
  /** the molecules that need a look, the worst first; no more than FLAGGED_KEPT of them */
  flagged: Flagged[];
  /** how many need a look in all */
  flaggedInAll: number;
}

/** How many molecules that need a look are listed: a page, a terminal and a JSON answer stay readable. */
export const FLAGGED_KEPT = 50;

/**
 * The checks by molecule. A molecule needs a look when its own numbers are over the limits the system is judged by:
 * the root mean square over its beads and over its bonds, any wrong hand or turned bond, any bond through a ring it
 * has a part in, an atom nearer than LIMITS.closest to another. `members` are in the order of `each`.
 */
export function breakdown(members: readonly Member[], each: Each): Breakdown {
  if (members.length !== each.closest.length) throw new Error(`The list by molecule got ${members.length} molecules and the numbers of ${each.closest.length}.`);
  interface Sum {
    row: KindChecks;
    beadSquares: number;
    bondSquares: number;
  }
  const sums = new Map<string, Sum>();
  const flagged: (Flagged & { score: number })[] = [];
  const inFile = members.map((_, m) => m).sort((a, b) => members[a].atom - members[b].atom || a - b);
  for (const m of inFile) {
    const { name, holds, atom, residues } = members[m];
    let sum = sums.get(name);
    if (!sum) {
      sum = { row: { name, molecules: 0, beads: { mean: 0, most: 0, count: 0 }, bonds: { mean: 0, most: 0, count: 0 }, hands: { count: 0, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: { rings: 0, molecules: 0 }, closest: null, flagged: 0 }, beadSquares: 0, bondSquares: 0 };
      sums.set(name, sum);
    }
    const { row } = sum;
    const number = row.molecules + 1;
    row.molecules += holds;
    sum.beadSquares += each.beadSquares[m];
    sum.bondSquares += each.bondSquares[m];
    row.beads.most = Math.max(row.beads.most, each.beadMost[m]);
    row.beads.count += each.beadCount[m];
    row.bonds.most = Math.max(row.bonds.most, each.bondMost[m]);
    row.bonds.count += each.bondCount[m];
    row.hands.count += each.handCount[m];
    row.hands.wrong += each.handWrong[m];
    row.doubles.count += each.doubleCount[m];
    row.doubles.wrong += each.doubleWrong[m];
    row.threaded.rings += each.ringCount[m];
    if (each.threaded[m] > 0) row.threaded.molecules++;
    if (Number.isFinite(each.closest[m])) row.closest = Math.min(row.closest ?? Infinity, each.closest[m]);

    const beadOff = Math.sqrt(each.beadSquares[m] / Math.max(1, each.beadCount[m]));
    const bondOff = Math.sqrt(each.bondSquares[m] / Math.max(1, each.bondCount[m]));
    const one: Flagged & { score: number } = { molecule: m, name, number, holds, atom, residues, score: 0 };
    // What makes it another molecule comes first, then what a minimization cannot undo, then what it may undo
    if (each.handWrong[m] > 0) (one.hands = each.handWrong[m]), (one.score += 1000 * each.handWrong[m]);
    if (each.doubleWrong[m] > 0) (one.doubles = each.doubleWrong[m]), (one.score += 1000 * each.doubleWrong[m]);
    if (each.threaded[m] > 0) (one.threaded = each.threaded[m]), (one.score += 100 * each.threaded[m]);
    if (each.closest[m] < LIMITS.closest) (one.closest = each.closest[m]), (one.score += 10 * (LIMITS.closest / Math.max(each.closest[m], 1e-6)));
    if (beadOff > LIMITS.beadOff) (one.beads = beadOff), (one.score += beadOff / LIMITS.beadOff);
    if (bondOff > LIMITS.bondOff) (one.bonds = bondOff), (one.score += bondOff / LIMITS.bondOff);
    if (one.score > 0) {
      row.flagged++;
      flagged.push(one);
    }
  }
  for (const { row, beadSquares, bondSquares } of sums.values()) {
    row.beads.mean = Math.sqrt(beadSquares / Math.max(1, row.beads.count));
    row.bonds.mean = Math.sqrt(bondSquares / Math.max(1, row.bonds.count));
  }
  flagged.sort((a, b) => b.score - a.score || a.atom - b.atom);
  return { kinds: [...sums.values()].map(({ row }) => row), flagged: flagged.slice(0, FLAGGED_KEPT).map(({ score: _score, ...rest }) => rest), flaggedInAll: flagged.length };
}
