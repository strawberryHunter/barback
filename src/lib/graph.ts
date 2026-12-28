/** Small graph routines on heavy atoms: neighbours, rings, canonical keys, isomorphism. */

export type Bond = [number, number];

export function neighbours(n: number, bonds: readonly Bond[]): number[][] {
  const nbr: number[][] = Array.from({ length: n }, () => []);
  for (const [i, j] of bonds) {
    if (!(i >= 0 && i < n && j >= 0 && j < n) || i === j) throw new Error(`bond ${i}-${j} does not fit ${n} atoms`);
    nbr[i].push(j);
    nbr[j].push(i);
  }
  for (const a of nbr) a.sort((x, y) => x - y);
  return nbr;
}

/** Connected pieces of the atoms in `within` (all atoms when it is left out), each sorted. */
export function components(nbr: readonly number[][], within?: ReadonlySet<number>): number[][] {
  const seen = new Set<number>();
  const out: number[][] = [];
  for (let s = 0; s < nbr.length; s++) {
    if (seen.has(s) || (within && !within.has(s))) continue;
    const piece = [s];
    seen.add(s);
    for (let k = 0; k < piece.length; k++)
      for (const b of nbr[piece[k]])
        if (!seen.has(b) && (!within || within.has(b))) {
          seen.add(b);
          piece.push(b);
        }
    out.push(piece.sort((a, b) => a - b));
  }
  return out;
}

/** One shortest path from a to b that does not use atom `avoid`, as the atoms on it; null when longer than max atoms. */
function pathAvoiding(nbr: readonly number[][], a: number, b: number, avoid: number, max: number): number[] | null {
  const from = new Map<number, number>([[a, -1]]);
  let front = [a];
  for (let len = 1; len < max && front.length; len++) {
    const next: number[] = [];
    for (const x of front)
      for (const y of nbr[x]) {
        if (y === avoid || from.has(y)) continue;
        from.set(y, x);
        if (y === b) {
          const path = [b];
          for (let p = x; p !== -1; p = from.get(p)!) path.push(p);
          return path;
        }
        next.push(y);
      }
    front = next;
  }
  return null;
}

/**
 * Rings of up to `max` atoms that are not sums of smaller rings, each as atoms in ring order.
 * Naphthalene gives its two six-rings and not the ten-ring around them.
 */
export function findRings(nbr: readonly number[][], max = 8): number[][] {
  const bondId = new Map<string, number>();
  const id = (i: number, j: number) => {
    const k = i < j ? `${i}-${j}` : `${j}-${i}`;
    let v = bondId.get(k);
    if (v === undefined) bondId.set(k, (v = bondId.size));
    return v;
  };
  const found = new Map<string, { atoms: number[]; bits: bigint }>();
  for (let v = 0; v < nbr.length; v++)
    for (let x = 0; x < nbr[v].length; x++)
      for (let y = x + 1; y < nbr[v].length; y++) {
        const path = pathAvoiding(nbr, nbr[v][x], nbr[v][y], v, max - 1);
        if (!path) continue;
        const atoms = [v, ...path];
        let bits = 0n;
        atoms.forEach((a, k) => (bits |= 1n << BigInt(id(a, atoms[(k + 1) % atoms.length]))));
        found.set(bits.toString(36), { atoms, bits });
      }
  const rings = [...found.values()].sort((a, b) => a.atoms.length - b.atoms.length);
  const basis: bigint[] = []; // reduced, by leading bit
  const reduce = (v: bigint) => {
    for (const b of basis) if ((v ^ b) < v) v ^= b;
    return v;
  };
  const insert = (v: bigint) => {
    v = reduce(v);
    if (v) {
      basis.push(v);
      basis.sort((a, b) => (a < b ? 1 : -1));
    }
  };
  const out: number[][] = [];
  for (let k = 0; k < rings.length; ) {
    let e = k;
    while (e < rings.length && rings[e].atoms.length === rings[k].atoms.length) e++;
    const keep = rings.slice(k, e).filter((r) => reduce(r.bits) !== 0n);
    out.push(...keep.map((r) => r.atoms));
    for (const r of keep) insert(r.bits);
    k = e;
  }
  return out;
}

/** Colour refinement: equal numbers = atoms this method cannot tell apart. Numbers depend on the labels only. */
export function refine(labels: readonly string[], nbr: readonly number[][]): number[] {
  const rank = (keys: string[]) => {
    const order = new Map([...new Set(keys)].sort().map((k, i) => [k, i]));
    return keys.map((k) => order.get(k)!);
  };
  let colour = rank([...labels]);
  let classes = new Set(colour).size;
  for (;;) {
    const next = rank(colour.map((c, i) => `${String(c).padStart(5, "0")}|${nbr[i].map((j) => colour[j]).sort((a, b) => a - b).map((x) => String(x).padStart(5, "0")).join(",")}`));
    const n = new Set(next).size;
    colour = next;
    if (n === classes) return colour;
    classes = n;
  }
}

/**
 * A string that is the same for two labelled graphs exactly when they are the same graph. Ties of the colour
 * refinement are broken by trying every member of the first tied class, so it is meant for small fragments.
 */
export function canonicalKey(labels: readonly string[], bonds: readonly Bond[]): string {
  const nbr = neighbours(labels.length, bonds);
  let best: string | null = null;
  const visit = (current: string[]) => {
    const colour = refine(current, nbr);
    const count = new Map<number, number>();
    for (const c of colour) count.set(c, (count.get(c) ?? 0) + 1);
    const tied = [...count].filter(([, k]) => k > 1).map(([c]) => c).sort((a, b) => a - b)[0];
    if (tied === undefined) {
      const at: number[] = [];
      colour.forEach((c, i) => (at[c] = i));
      const edges = bonds.map(([i, j]) => (colour[i] < colour[j] ? [colour[i], colour[j]] : [colour[j], colour[i]])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const text = `${at.map((i) => labels[i]).join(" ")}/${edges.map((e) => e.join("-")).join(" ")}`;
      if (best === null || text < best) best = text;
      return;
    }
    const keyed = colour.map((c, i) => `${String(c).padStart(5, "0")}${labels[i]}`);
    colour.forEach((c, i) => {
      if (c !== tied) return;
      const next = [...keyed];
      next[i] += "*";
      visit(next);
    });
  };
  visit([...labels]);
  return best ?? "";
}

/** For each atom of a the matching atom of b, or null when the labelled graphs differ. `fits` can forbid single matches. */
export function isomorphism(aLabels: readonly string[], aNbr: readonly number[][], bLabels: readonly string[], bNbr: readonly number[][], fits: (a: number, b: number) => boolean = () => true): number[] | null {
  const n = aLabels.length;
  if (n !== bLabels.length) return null;
  // refine both together so that the colours can be compared
  const joint = refine([...aLabels, ...bLabels], [...aNbr, ...bNbr.map((x) => x.map((j) => j + n))]);
  const ca = joint.slice(0, n);
  const cb = joint.slice(n);
  if ([...ca].sort((x, y) => x - y).join() !== [...cb].sort((x, y) => x - y).join()) return null;
  const byColour = new Map<number, number[]>();
  cb.forEach((c, j) => byColour.set(c, [...(byColour.get(c) ?? []), j]));
  // visit atoms so that each one after the first of its piece touches an earlier one
  const order: number[] = [];
  const seen = new Set<number>();
  const starts = [...ca.keys()].sort((x, y) => byColour.get(ca[x])!.length - byColour.get(ca[y])!.length);
  for (const s of starts) {
    if (seen.has(s)) continue;
    seen.add(s);
    const queue = [s];
    for (let k = 0; k < queue.length; k++) {
      order.push(queue[k]);
      for (const j of aNbr[queue[k]])
        if (!seen.has(j)) {
          seen.add(j);
          queue.push(j);
        }
    }
  }
  const map = new Array<number>(n).fill(-1);
  const used = new Set<number>();
  const place = (k: number): boolean => {
    if (k === n) return true;
    const i = order[k];
    const bound = aNbr[i].filter((j) => map[j] >= 0);
    for (const j of byColour.get(ca[i])!) {
      if (used.has(j) || aNbr[i].length !== bNbr[j].length || !bound.every((x) => bNbr[j].includes(map[x])) || !fits(i, j)) continue;
      map[i] = j;
      used.add(j);
      if (place(k + 1)) return true;
      map[i] = -1;
      used.delete(j);
    }
    return false;
  };
  return place(0) ? map : null;
}

/**
 * The bonds that are in no ring (bridges), as "i-j" with i < j. Tarjan's rule: a bond is a bridge when the
 * subtree below it has no edge back above it.
 */
export function bridges(nbr: readonly number[][]): Set<string> {
  const n = nbr.length;
  const order = new Array<number>(n).fill(-1);
  const low = new Array<number>(n).fill(0);
  const out = new Set<string>();
  let clock = 0;
  for (let root = 0; root < n; root++) {
    if (order[root] >= 0) continue;
    // iterative depth-first search: [atom, atom it came from, next neighbour to look at]
    const stack: [number, number, number][] = [[root, -1, 0]];
    order[root] = low[root] = clock++;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [v, from] = top;
      if (top[2] < nbr[v].length) {
        const w = nbr[v][top[2]++];
        if (w === from) continue; // the bond it came along; a second bond to the same atom is a ring of two
        if (order[w] < 0) {
          order[w] = low[w] = clock++;
          stack.push([w, v, 0]);
        } else low[v] = Math.min(low[v], order[w]);
      } else {
        stack.pop();
        if (from >= 0) {
          low[from] = Math.min(low[from], low[v]);
          if (low[v] > order[from]) out.add(from < v ? `${from}-${v}` : `${v}-${from}`);
        }
      }
    }
  }
  return out;
}
