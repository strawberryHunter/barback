/**
 * All ways to cover a molecule with tiles, as a graph of partial covers. Every cover is one path from the first to the
 * last state, so the best cover, the sum over all covers and the probability of each tile come from simple passes.
 */
import type { Chem } from "./perceive";
import type { Tile } from "./tiles";

export interface Lattice {
  /**
   * Edge e covers with tile `tile[e]`, and with `second[e]` too unless that is -1, and leads from state `from[e]` to
   * state `to[e]`. Edges are sorted by `from`. Two tiles are laid at once when they share the atom to be covered next;
   * one after the other they would be counted in both orders.
   */
  from: Int32Array;
  to: Int32Array;
  tile: Int32Array;
  second: Int32Array;
  states: number;
  /** number of the finished cover, always the last state */
  end: number;
}

/** Order in which atoms are covered: depth first from an end, so that few atoms are half done at any time. */
export function coverOrder(c: Chem): number[] {
  const n = c.atoms.length;
  const seen = new Array<boolean>(n).fill(false);
  const order: number[] = [];
  const far = (s: number) => {
    const reached = new Set([s]);
    const q = [s];
    for (let k = 0; k < q.length; k++)
      for (const y of c.nbr[q[k]])
        if (!reached.has(y)) {
          reached.add(y);
          q.push(y);
        }
    return q[q.length - 1];
  };
  const branch = (x: number, from: number) => {
    const reached = new Set([x, from]);
    const q = [x];
    for (let k = 0; k < q.length; k++)
      for (const y of c.nbr[q[k]])
        if (!reached.has(y) && !seen[y]) {
          reached.add(y);
          q.push(y);
        }
    return q.length;
  };
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    stack.push(far(s));
    while (stack.length) {
      const x = stack.pop()!;
      if (seen[x]) continue;
      seen[x] = true;
      order.push(x);
      // the smallest branch is taken first, so it goes on the stack last
      const next = c.nbr[x].filter((y) => !seen[y]).map((y) => ({ y, size: branch(y, x) }));
      next.sort((a, b) => b.size - a.size);
      for (const { y } of next) stack.push(y);
    }
  }
  return order;
}

/** Above this number of partial covers the search stops with an error instead of hanging the page. */
const MAX_STATES = 300000;

/** Null when the tiles cannot cover the molecule. */
export function buildLattice(c: Chem, tiles: readonly Tile[]): Lattice | null {
  const n = c.atoms.length;
  const order = coverOrder(c);
  const rank = new Array<number>(n);
  order.forEach((a, i) => (rank[a] = i));
  const starting: { own: number[]; shared: number[]; id: number }[][] = Array.from({ length: n }, () => []);
  tiles.forEach((t, id) => {
    const own = t.atoms.filter((a) => !t.shared.includes(a)).map((a) => rank[a]);
    const shared = t.shared.map((a) => rank[a]);
    for (const r of [...own, ...shared]) starting[r].push({ own, shared, id });
  });
  // A state is the first atom that is not done and, from there on, what is left of each touched atom: 2, 1 (half) or 0.
  const number = new Map<string, number>();
  const states: { first: number; cells: Uint8Array }[] = [];
  const buckets: number[][] = Array.from({ length: n + 1 }, () => []);
  const add = (first: number, cells: Uint8Array): number => {
    const key = `${first}:${cells.join("")}`;
    let id = number.get(key);
    if (id === undefined) {
      id = states.length;
      if (id > MAX_STATES) throw new Error(`The mapping search is too large for this molecule (${n} heavy atoms).`);
      number.set(key, id);
      states.push({ first, cells });
      buckets[first].push(id);
    }
    return id;
  };
  add(0, new Uint8Array(0));
  const edges: [number, number, number, number][] = [];
  type Start = (typeof starting)[number][number];
  for (let first = 0; first < n; first++) {
    const whole = starting[first].filter((t) => !t.shared.includes(first));
    const partial = starting[first].filter((t) => t.shared.includes(first));
    const lay = (cells: Uint8Array, t: Start): Uint8Array | null => {
      const left = (r: number) => (r < first ? 0 : r - first < cells.length ? cells[r - first] : 2);
      if (t.own.some((r) => left(r) !== 2) || t.shared.some((r) => left(r) < 1)) return null;
      const next = new Uint8Array(Math.max(cells.length, ...t.own.map((r) => r - first + 1), ...t.shared.map((r) => r - first + 1))).fill(2);
      next.set(cells);
      for (const r of t.own) next[r - first] = 0;
      for (const r of t.shared) next[r - first] -= 1;
      return next;
    };
    const finish = (from: number, cells: Uint8Array, id: number, second: number) => {
      let skip = 0;
      while (skip < cells.length && cells[skip] === 0) skip++;
      let end = cells.length;
      while (end > skip && cells[end - 1] === 2) end--;
      edges.push([from, add(first + skip, cells.slice(skip, end)), id, second]);
    };
    for (const from of buckets[first]) {
      const { cells } = states[from];
      if (cells[0] === 1) {
        for (const t of partial) {
          const next = lay(cells, t);
          if (next) finish(from, next, t.id, -1);
        }
        continue;
      }
      for (const t of whole) {
        const next = lay(cells, t);
        if (next) finish(from, next, t.id, -1);
      }
      for (let i = 0; i < partial.length; i++) {
        const half = lay(cells, partial[i]);
        if (!half) continue;
        for (let j = i + 1; j < partial.length; j++) {
          const next = lay(half, partial[j]);
          if (next) finish(from, next, partial[i].id, partial[j].id);
        }
      }
    }
  }
  if (!buckets[n].length) return null;
  // states are numbered by first atom, so that every edge goes to a higher number
  const place = new Int32Array(states.length);
  buckets.flat().forEach((s, i) => (place[s] = i));
  const sorted = edges.map(([f, t, id, second]) => [place[f], place[t], id, second]).sort((x, y) => x[0] - y[0]);
  const column = (k: number) => Int32Array.from(sorted, (e) => e[k]);
  return { from: column(0), to: column(1), tile: column(2), second: column(3), states: states.length, end: states.length - 1 };
}

const edgeScore = (l: Lattice, score: ArrayLike<number>, e: number) => score[l.tile[e]] + (l.second[e] < 0 ? 0 : score[l.second[e]]);

/** Tiles of the cover with the highest sum of scores. */
export function bestPath(l: Lattice, score: ArrayLike<number>): { tiles: number[]; score: number } {
  const best = new Float64Array(l.states).fill(-Infinity);
  const via = new Int32Array(l.states).fill(-1);
  best[0] = 0;
  for (let e = 0; e < l.from.length; e++) {
    const s = best[l.from[e]] + edgeScore(l, score, e);
    if (s > best[l.to[e]]) {
      best[l.to[e]] = s;
      via[l.to[e]] = e;
    }
  }
  const tiles: number[] = [];
  for (let s = l.end; s !== 0; s = l.from[via[s]]) {
    if (l.second[via[s]] >= 0) tiles.push(l.second[via[s]]);
    tiles.push(l.tile[via[s]]);
  }
  return { tiles: tiles.reverse(), score: best[l.end] };
}

/** The k covers with the highest sums of scores, the best first; all of them when the molecule has fewer. */
export function bestPaths(l: Lattice, score: ArrayLike<number>, k: number): { tiles: number[]; score: number }[] {
  if (!Number.isInteger(k) || k < 1) throw new Error(`cannot list the best ${k} covers`);
  // the k best ways to reach each state, best first: sum so far, last edge, place of the way it goes on from
  const ways: [sum: number, edge: number, place: number][][] = Array.from({ length: l.states }, () => []);
  ways[0].push([0, -1, -1]);
  for (let e = 0; e < l.from.length; e++) {
    const s = edgeScore(l, score, e);
    const list = ways[l.to[e]];
    const before = ways[l.from[e]];
    for (let place = 0; place < before.length; place++) {
      const sum = before[place][0] + s;
      if (list.length === k && sum <= list[k - 1][0]) break;
      let at = list.length;
      while (at > 0 && list[at - 1][0] < sum) at--;
      list.splice(at, 0, [sum, e, place]);
      if (list.length > k) list.pop();
    }
  }
  return ways[l.end].map((last) => {
    const tiles: number[] = [];
    for (let way = last; way[1] >= 0; way = ways[l.from[way[1]]][way[2]]) {
      if (l.second[way[1]] >= 0) tiles.push(l.second[way[1]]);
      tiles.push(l.tile[way[1]]);
    }
    return { tiles: tiles.reverse(), score: last[0] };
  });
}

const logAdd = (a: number, b: number) => (a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));

/** Log of the sum of exp(score) over all covers, and the probability that a cover drawn with these weights has each tile. */
export function marginals(l: Lattice, score: ArrayLike<number>): { logZ: number; p: Float64Array } {
  const fwd = new Float64Array(l.states).fill(-Infinity);
  const bwd = new Float64Array(l.states).fill(-Infinity);
  fwd[0] = 0;
  bwd[l.end] = 0;
  for (let e = 0; e < l.from.length; e++) fwd[l.to[e]] = logAdd(fwd[l.to[e]], fwd[l.from[e]] + edgeScore(l, score, e));
  for (let e = l.from.length - 1; e >= 0; e--) bwd[l.from[e]] = logAdd(bwd[l.from[e]], bwd[l.to[e]] + edgeScore(l, score, e));
  const logZ = fwd[l.end];
  const p = new Float64Array(score.length);
  for (let e = 0; e < l.from.length; e++) {
    const x = fwd[l.from[e]] + edgeScore(l, score, e) + bwd[l.to[e]] - logZ;
    if (x < -40) continue;
    p[l.tile[e]] += Math.exp(x);
    if (l.second[e] >= 0) p[l.second[e]] += Math.exp(x);
  }
  return { logZ, p };
}
