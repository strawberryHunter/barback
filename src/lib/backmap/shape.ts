/**
 * What stays as it is in a molecule while its atoms move to the beads: bond lengths, angles, rings, double bonds, and
 * the hand of every centre (R or S). All of it is read off one atomistic structure. Lengths are nm.
 */
export type Pair = [number, number];

export interface Atom {
  name: string;
  element: string;
  residue: string;
  residueNumber: number;
}

export interface Molecule {
  name: string;
  atoms: Atom[];
  bonds: Pair[];
  /** nm, three numbers per atom, not cut by the edge of a box */
  positions: Float64Array;
}

export interface Shape {
  /** two atoms for every distance that stays: first the bonds, then across angles, then across bonds that cannot turn */
  pairs: Uint32Array;
  /** nm */
  lengths: Float64Array;
  /** four atoms for every centre that has a hand: the centre and three neighbours */
  centres: Uint32Array;
  /** signed volume between those, nm³; its sign is the hand */
  volumes: Float64Array;
  /** how to give each centre its other hand without changing a bond or an angle; null where it is held by rings on all sides */
  flips: (Flip | null)[];
  /** four atoms for every double bond, ester or amide outside of a ring: they have a cis and a trans side */
  stiff: Uint32Array;
  /** for each of them 1 when the outer two atoms lie on the same side, -1 when they lie on opposite sides */
  cis: Int8Array;
  /** atoms up to three bonds away from each atom, sorted: they do not repel it */
  near: Uint32Array[];
  /** atoms of each ring, in order around it */
  rings: number[][];
}

/** Either two hydrogens change places, or some atoms are mirrored in the plane of three others. */
export type Flip = { swap: Pair } | { mirror: number[]; plane: [number, number, number] };

export function neighbours(count: number, bonds: readonly Pair[]): number[][] {
  const lists: number[][] = Array.from({ length: count }, () => []);
  for (const [i, j] of bonds) {
    if (!(i >= 0 && i < count && j >= 0 && j < count) || i === j) throw new Error(`Bond ${i + 1}-${j + 1} does not fit a molecule of ${count} atoms.`);
    lists[i].push(j);
    lists[j].push(i);
  }
  return lists;
}

/** Smallest ring through each bond, up to `most` atoms, every ring once. */
export function findRings(next: readonly number[][], most = 8): number[][] {
  const found = new Map<string, number[]>();
  for (let a = 0; a < next.length; a++) {
    for (const b of next[a]) {
      if (b < a) continue;
      // Shortest way from a to b that does not use their bond
      const from = new Map<number, number>([[a, -1]]);
      let front = [a];
      for (let length = 2; length <= most && front.length > 0 && !from.has(b); length++) {
        const further: number[] = [];
        for (const x of front) {
          for (const y of next[x]) {
            if (from.has(y) || (x === a && y === b)) continue;
            from.set(y, x);
            further.push(y);
          }
        }
        front = further;
      }
      if (!from.has(b)) continue;
      const ring: number[] = [];
      for (let at = b; at !== -1; at = from.get(at)!) ring.push(at);
      found.set([...ring].sort((x, y) => x - y).join(" "), ring);
    }
  }
  return [...found.values()];
}

const at = (x: Float64Array, i: number): [number, number, number] => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
const minus = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const distance = (x: Float64Array, i: number, j: number) => Math.hypot(...minus(at(x, i), at(x, j)));

/** Signed volume between a centre and three neighbours; mirrored positions give the opposite sign. */
export function volume(x: Float64Array, centre: number, a: number, b: number, c: number): number {
  const o = at(x, centre);
  return dot(minus(at(x, a), o), cross(minus(at(x, b), o), minus(at(x, c), o)));
}

/** 1 when a and d lie on the same side of the bond b-c, -1 when they lie on opposite sides. */
export function side(x: Float64Array, a: number, b: number, c: number, d: number): number {
  const axis = minus(at(x, c), at(x, b));
  const flat = (v: [number, number, number]) => minus(v, axis.map((k) => (k * dot(v, axis)) / dot(axis, axis)));
  const [u, v] = [flat(minus(at(x, a), at(x, b))), flat(minus(at(x, d), at(x, c)))];
  return dot(u, v) / Math.sqrt(dot(u, u) * dot(v, v));
}

/** Longest bond, in nm, that is still partly a double bond, by its two elements. Single bonds between flat atoms are longer. */
const DOUBLE: Record<string, number> = { CC: 0.1435, CN: 0.1395, NN: 0.1335, CO: 0.138, CS: 0.17 };

export function shapeOf({ atoms, bonds, positions, name }: Molecule): Shape {
  const count = atoms.length;
  if (positions.length !== 3 * count) throw new Error(`${name}: ${count} atoms, but ${positions.length / 3} positions.`);
  const next = neighbours(count, bonds);
  const rings = findRings(next);
  const key = (b: number, c: number) => (b < c ? `${b} ${c}` : `${c} ${b}`);
  const inRing = new Set(rings.flatMap((ring) => ring.map((a, k) => key(a, ring[(k + 1) % ring.length]))));

  const isFlat = next.map((around, centre) => {
    if (around.length === 2) return "CN".includes(atoms[centre].element);
    if (around.length !== 3) return false;
    const [a, b, c] = around.map((k) => distance(positions, centre, k));
    return Math.abs(volume(positions, centre, around[0], around[1], around[2])) < 0.15 * a * b * c;
  });
  const cannotTurn = (b: number, c: number) => {
    if (inRing.has(key(b, c))) return true;
    const long = DOUBLE[[atoms[b].element, atoms[c].element].sort().join("")];
    if (long === undefined || distance(positions, b, c) > long) return false;
    // An ester is flat as well, although its oxygen has only single bonds
    const isEster = (o: number, k: number) => atoms[o].element === "O" && next[o].length === 2 && isFlat[k] && next[k].some((end) => end !== o && atoms[end].element === "O" && next[end].length === 1);
    return (isFlat[b] && isFlat[c]) || isEster(b, c) || isEster(c, b);
  };

  const pairs: number[] = [];
  const known = new Set<number>();
  const keep = (i: number, j: number) => {
    const both = Math.min(i, j) * count + Math.max(i, j);
    if (i === j || known.has(both)) return;
    known.add(both);
    pairs.push(i, j);
  };
  for (const [i, j] of bonds) keep(i, j);
  for (const around of next) for (let i = 0; i < around.length; i++) for (let j = i + 1; j < around.length; j++) keep(around[i], around[j]);
  const stiff: number[] = [];
  for (const [b, c] of bonds) {
    if (next[b].length < 2 || next[c].length < 2 || !cannotTurn(b, c)) continue;
    for (const a of next[b]) for (const d of next[c]) if (a !== c && d !== b && a !== d) {
      keep(a, d);
      // In a ring the hands of its atoms say what is cis and trans; its bends may differ
      if (!inRing.has(key(b, c)) && Math.abs(side(positions, a, b, c, d)) > 0.5) stiff.push(a, b, c, d);
    }
  }

  const centres: number[] = [];
  const volumes: number[] = [];
  next.forEach((around, centre) => {
    if (around.length < 3 || isFlat[centre]) return;
    centres.push(centre, around[0], around[1], around[2]);
    volumes.push(volume(positions, centre, around[0], around[1], around[2]));
  });

  const flips = Array.from(volumes, (_, k) => flipOf(centres[4 * k], next, atoms));

  const near = next.map((_, from) => {
    const seen = new Set([from]);
    let front = [from];
    for (let step = 0; step < 3; step++) front = front.flatMap((x) => next[x].filter((y) => !seen.has(y) && seen.add(y)));
    seen.delete(from);
    return Uint32Array.from(seen).sort();
  });

  return {
    pairs: Uint32Array.from(pairs),
    lengths: Float64Array.from({ length: pairs.length / 2 }, (_, k) => distance(positions, pairs[2 * k], pairs[2 * k + 1])),
    centres: Uint32Array.from(centres),
    volumes: Float64Array.from(volumes),
    flips,
    stiff: Uint32Array.from(stiff),
    cis: Int8Array.from({ length: stiff.length / 4 }, (_, k) => Math.sign(side(positions, stiff[4 * k], stiff[4 * k + 1], stiff[4 * k + 2], stiff[4 * k + 3]))),
    near,
    rings,
  };
}

function flipOf(centre: number, next: readonly number[][], atoms: readonly Atom[]): Flip | null {
  const around = next[centre];
  const light = around.filter((k) => atoms[k].element === "H");
  if (light.length >= 2) return { swap: [light[0], light[1]] };
  if (around.length === 3) return { mirror: [centre], plane: [around[0], around[1], around[2]] };
  // The smallest branch goes along to the other side
  let smallest: number[] | null = null;
  let from = -1;
  for (const start of around) {
    const branch = [start];
    const seen = new Set([centre, start]);
    for (let k = 0; k < branch.length; k++) for (const y of next[branch[k]]) if (!seen.has(y)) {
      seen.add(y);
      branch.push(y);
    }
    const isRing = around.some((k) => k !== start && seen.has(k));
    if (!isRing && (!smallest || branch.length < smallest.length)) [smallest, from] = [branch, start];
  }
  if (!smallest) return null;
  const [a, b, c] = around.filter((k) => k !== from);
  return { mirror: [centre, ...smallest], plane: [a, b, c] };
}
