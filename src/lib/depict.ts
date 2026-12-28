/**
 * The picture of a molecule with its beads, as numbers only: where every atom goes, which way the shape of a bead runs
 * and where its type is written. The page, the report and the film all draw from it, so a molecule looks the same in
 * all three.
 *
 * Atoms are placed as a chemist draws them: bonds of one length, rings regular, chains in zigzag. The distances that
 * takes are known for every pair of atoms, and the places are found by letting the pairs pull until they fit (stress
 * majorization). The flattened positions of the file are one of the starts, so a drawing keeps the look of the
 * structure where it can.
 */
import type { MoleculeResult } from "./analyze";
import { bridges } from "./graph";
import { fit, project, springLayout, type Point } from "./layout";
import type { Chem } from "./perceive";

/** Shortest number of bonds between any two atoms; Infinity between pieces that are not connected. */
function bondDistances(chem: Chem): number[][] {
  const n = chem.atoms.length;
  return chem.nbr.map((_, s) => {
    const d = new Array<number>(n).fill(Infinity);
    d[s] = 0;
    const queue = [s];
    for (let k = 0; k < queue.length; k++)
      for (const y of chem.nbr[queue[k]])
        if (d[y] === Infinity) {
          d[y] = d[queue[k]] + 1;
          queue.push(y);
        }
    return d;
  });
}

/** The distance each pair of atoms should have in the drawing, in bond lengths. */
export function drawnDistances(chem: Chem): number[][] {
  const steps = bondDistances(chem);
  // along a zigzag with angles of 120 degrees every second atom is sqrt(3) away
  const zigzag = (k: number) => (k % 2 === 0 ? (k / 2) * Math.sqrt(3) : Math.hypot(((k - 1) / 2) * Math.sqrt(3) + Math.sqrt(3) / 2, 0.5));
  const d = steps.map((row) => row.map((k) => (k === Infinity ? 0 : zigzag(k))));
  // two neighbours of an atom between two double bonds or at a triple bond are in line with it
  const straight = chem.nbr.map((nbr, c) => {
    if (nbr.length !== 2 || chem.ring[c]) return false;
    const orders = nbr.map((x) => chem.order[chem.bonds.findIndex(([i, j]) => (i === c && j === x) || (j === c && i === x))]);
    return orders[0] + orders[1] >= 4;
  });
  straight.forEach((yes, c) => {
    if (yes) d[chem.nbr[c][0]][chem.nbr[c][1]] = d[chem.nbr[c][1]][chem.nbr[c][0]] = 2;
  });
  // and so are the two ends of a bond between two such atoms, as in C-C#C-C
  for (const [i, j] of chem.bonds)
    if (straight[i] && straight[j]) {
      const [a, b] = [chem.nbr[i].find((x) => x !== j)!, chem.nbr[j].find((x) => x !== i)!];
      d[a][b] = d[b][a] = 3;
    }
  // inside a ring the distances are those of a regular polygon
  for (const ring of chem.rings) {
    const m = ring.length;
    const unit = Math.sin(Math.PI / m);
    ring.forEach((a, i) =>
      ring.forEach((b, j) => {
        if (a !== b) d[a][b] = Math.sin((Math.PI * Math.abs(i - j)) / m) / unit;
      }),
    );
  }
  return d;
}

/**
 * The distances that a drawing must keep whatever else it does, with nothing between atoms further apart: bonded
 * atoms, two atoms on the same atom, and the atoms of one ring. The distance of two atoms many bonds apart depends on
 * which way the bonds between them turn, which a count of bonds cannot tell, so `drawnDistances` is only roughly
 * right for them and pulls rings out of shape; these few fit a drawing exactly and are used to tidy it at the end.
 * At a ring atom the bond out of the ring halves the angle the ring leaves, and where two rings share an atom the
 * angle between them is what the two rings leave.
 */
export function localDistances(chem: Chem, d: readonly number[][], steps: readonly number[][]): number[][] {
  const n = chem.atoms.length;
  const ringsOf = chem.atoms.map((_, a) => chem.rings.filter((r) => r.includes(a)));
  const together = (a: number, b: number) => ringsOf[a].some((r) => r.includes(b));
  const local = d.map((row, i) => row.map((x, j) => (i !== j && (steps[i][j] <= 2 || together(i, j)) ? x : 0)));
  const inner = (ring: readonly number[]) => Math.PI - (2 * Math.PI) / ring.length;
  const apart = (angle: number) => 2 * Math.sin(angle / 2);
  for (let b = 0; b < n; b++) {
    const rings = ringsOf[b];
    if (rings.length === 1) {
      const out = chem.nbr[b].filter((x) => !rings[0].includes(x));
      if (out.length !== 1) continue;
      for (const side of chem.nbr[b]) if (side !== out[0]) local[side][out[0]] = local[out[0]][side] = apart(Math.PI - inner(rings[0]) / 2);
    } else if (rings.length === 2 && chem.nbr[b].length === 3) {
      // the two neighbours that are in one of the rings only, across the atom that the rings share
      const [p, q] = chem.nbr[b].filter((x) => rings.filter((r) => r.includes(x)).length === 1);
      if (p !== undefined && q !== undefined && !together(p, q)) local[p][q] = local[q][p] = apart(2 * Math.PI - inner(rings[0]) - inner(rings[1]));
    }
  }
  return local;
}

/** Moves the points until their distances fit `d` as well as they can; near pairs count most, and `say` times as much. */
function relax(start: readonly Point[], d: readonly number[][], steps: readonly number[][], rounds: number, say: (i: number, j: number) => number = () => 1): { points: Point[]; stress: number } {
  const n = start.length;
  let p = start.map((q) => [...q] as Point);
  const weight = d.map((row, i) => row.map((x, j) => (i === j || !x ? 0 : say(i, j) / (x * x * x * (steps[i][j] === 1 ? 0.5 : 1)))));
  const sum = weight.map((row) => row.reduce((t, w) => t + w, 0));
  for (let round = 0; round < rounds; round++) {
    const next = p.map((q, i) => {
      if (!sum[i]) return q;
      let x = 0;
      let y = 0;
      for (let j = 0; j < n; j++) {
        const w = weight[i][j];
        if (!w) continue;
        const dx = q[0] - p[j][0];
        const dy = q[1] - p[j][1];
        const now = Math.hypot(dx, dy);
        const s = now > 1e-9 ? d[i][j] / now : 0;
        x += w * (p[j][0] + s * dx);
        y += w * (p[j][1] + s * dy);
      }
      return [x / sum[i], y / sum[i]] as Point;
    });
    // moving every atom at once overshoots in chains: half a step keeps it calm
    const moved = p.reduce((most, q, i) => Math.max(most, Math.abs(next[i][0] - q[0]), Math.abs(next[i][1] - q[1])), 0);
    p = p.map((q, i) => [(q[0] + next[i][0]) / 2, (q[1] + next[i][1]) / 2] as Point);
    if (moved < 1e-7) break; // nothing moves any more
  }
  let stress = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (weight[i][j]) stress += weight[i][j] * (Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) - d[i][j]) ** 2;
  return { points: p, stress: stress / n };
}

const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Pairs of bonds that cross in the drawing. */
export function crossings(points: readonly Point[], bonds: readonly (readonly [number, number])[]): number {
  let n = 0;
  for (let k = 0; k < bonds.length; k++)
    for (let l = k + 1; l < bonds.length; l++) {
      const [a, b] = bonds[k];
      const [c, e] = bonds[l];
      if (a === c || a === e || b === c || b === e) continue;
      const [pa, pb, pc, pe] = [points[a], points[b], points[c], points[e]];
      if (side(pa, pb, pc) * side(pa, pb, pe) < 0 && side(pc, pe, pa) * side(pc, pe, pb) < 0) n++;
    }
  return n;
}

/** Turned so that the molecule lies along the page and its bonds fall on the 30 degree directions of a drawing. */
function level(points: readonly Point[], bonds: readonly (readonly [number, number])[]): Point[] {
  const flat = project(points.map((p) => [p[0], p[1], 0]));
  let best = 0;
  let least = Infinity;
  for (let step = -30; step < 30; step++) {
    const turn = (step * Math.PI) / 180;
    // how far each bond is from a multiple of 30 degrees that is not level: 30, 90 and 150 are what a zigzag uses
    const off = bonds.reduce((t, [i, j]) => {
      const angle = Math.atan2(flat[j][1] - flat[i][1], flat[j][0] - flat[i][0]) + turn;
      return t + Math.sin(3 * (angle - Math.PI / 6)) ** 2;
    }, 0);
    if (off < least - 1e-9) {
      least = off;
      best = turn;
    }
  }
  return flat.map(([x, y]) => [x * Math.cos(best) - y * Math.sin(best), x * Math.sin(best) + y * Math.cos(best)] as Point);
}

/** Whether a point lies inside a polygon. */
function inside(p: Point, polygon: readonly Point[]): boolean {
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i], polygon[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

/** How badly a drawing runs into itself: bonds that cross, atoms inside a ring of others, atoms nearer than a bond is long. */
export function clash(points: readonly Point[], chem: Pick<Chem, "bonds" | "rings">): number {
  let t = 3 * crossings(points, chem.bonds);
  for (const ring of chem.rings) {
    const polygon = ring.map((a) => points[a]);
    points.forEach((p, a) => {
      if (!ring.includes(a) && inside(p, polygon)) t += 3;
    });
  }
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const dx = Math.abs(points[i][0] - points[j][0]);
      if (dx >= 0.95) continue;
      const far = Math.hypot(dx, points[i][1] - points[j][1]);
      // bonded atoms are one bond apart and add nothing
      if (far < 0.95) t += 12 * (0.95 - far) ** 2;
    }
  return t;
}

/** The drawing with branches moved until they no longer run into each other: mirrored at their bond, or turned half round. */
function unfold(points: readonly Point[], chem: Chem): Point[] {
  const loose = bridges(chem.nbr);
  const branches = chem.bonds
    .filter(([i, j]) => loose.has(i < j ? `${i}-${j}` : `${j}-${i}`))
    .flatMap(([i, j]) => [[i, j], [j, i]])
    .map(([i, j]) => {
      const reached = new Set([i, j]);
      const queue = [j];
      for (let k = 0; k < queue.length; k++)
        for (const y of chem.nbr[queue[k]])
          if (!reached.has(y)) {
            reached.add(y);
            queue.push(y);
          }
      return { i, j, atoms: queue };
    })
    .filter((b) => b.atoms.length <= chem.atoms.length / 2);
  let best = points.map((q) => [...q] as Point);
  let least = clash(best, chem);
  for (let pass = 0; pass < 4 && least > 0.05; pass++) {
    const before = least;
    for (const { i, j, atoms } of branches) {
      const ux = best[j][0] - best[i][0];
      const uy = best[j][1] - best[i][1];
      const l = ux * ux + uy * uy;
      if (l < 1e-9) continue;
      const [from, base] = [best, best[i]];
      const mirrored = (q: Point): Point => {
        const along = ((q[0] - base[0]) * ux + (q[1] - base[1]) * uy) / l;
        return [2 * (base[0] + along * ux) - q[0], 2 * (base[1] + along * uy) - q[1]];
      };
      const turned = (q: Point): Point => [2 * base[0] - q[0], 2 * base[1] - q[1]];
      for (const move of [mirrored, turned]) {
        const next = from.map((q) => [...q] as Point);
        for (const a of atoms) next[a] = move(from[a]);
        const now = clash(next, chem);
        if (now < least - 1e-6) {
          best = next;
          least = now;
        }
      }
    }
    if (least > before - 1e-6) break;
  }
  return best;
}

/** Points whose distances are as close to `d` as a flat picture allows in one step (classical scaling). */
function unroll(d: readonly number[][]): Point[] {
  const n = d.length;
  const square = d.map((row) => row.map((x) => x * x));
  const mean = square.map((row) => row.reduce((t, x) => t + x, 0) / n);
  const all = mean.reduce((t, x) => t + x, 0) / n;
  const b = square.map((row, i) => row.map((x, j) => -0.5 * (x - mean[i] - mean[j] + all)));
  const unit = (v: number[]) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
  const found: { v: number[]; size: number }[] = [];
  for (let k = 0; k < 2; k++) {
    let v = unit(d.map((_, i) => Math.cos(1 + 2.3 * i + k)));
    let size = 0;
    for (let round = 0; round < 80; round++) {
      const w = b.map((row) => row.reduce((t, x, j) => t + x * v[j], 0));
      for (const f of found) {
        const share = w.reduce((t, x, i) => t + x * f.v[i], 0);
        w.forEach((_, i) => (w[i] -= share * f.v[i]));
      }
      size = Math.hypot(...w);
      v = unit(w);
    }
    found.push({ v, size });
  }
  return d.map((_, i) => [found[0].v[i] * Math.sqrt(found[0].size), found[1].v[i] * Math.sqrt(found[1].size)] as Point);
}

/** How much say the distance of two far atoms has while a drawing is tidied, against 1 for the distances that must hold: tried in turn. */
const HOLD = [0.02, 0.2, 1];

/** Places for the atoms, in bond lengths. `xyz` (Angstrom) is used as one of the starts when the file holds positions. */
export function place(chem: Chem, xyz: readonly (readonly number[])[] = []): Point[] {
  const n = chem.atoms.length;
  if (n < 2) return chem.atoms.map(() => [0, 0] as Point);
  const steps = bondDistances(chem);
  const d = drawnDistances(chem);
  const starts: Point[][] = [unroll(d), springLayout(chem, 1, 300)];
  if (xyz.length === n) starts.unshift(project(xyz).map(([x, y]) => [x / 1.45, y / 1.45] as Point));
  let seed = 5;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const own = starts.length;
  let best: { points: Point[]; cost: number; clash: number } | null = null;
  // the starts from the molecule itself are enough for most; one that still runs into itself gets shaken and tried again
  for (let k = 0; k < own + 16; k++) {
    if (k >= own) {
      if (best && best.clash < 0.05) break;
      const wide = 1.5 + 0.5 * (k - own);
      starts.push(starts[(k - own) % own].map(([x, y]) => [x + wide * (random() - 0.5), y + wide * (random() - 0.5)] as Point));
    }
    let { points, stress } = relax(starts[k], d, steps, 200);
    let hit = clash(points, chem);
    if (hit > 0.05) {
      const again = relax(unfold(points, chem), d, steps, 60);
      const now = clash(again.points, chem);
      if (now + again.stress < hit + stress) {
        points = again.points;
        stress = again.stress;
        hit = now;
      }
    }
    if (!best || hit + stress < best.cost - 1e-6) best = { points, cost: hit + stress, clash: hit };
  }
  // the whole is laid out; now every ring is made regular and every angle even, unless that runs parts into each other
  // (atoms further apart keep the distance they have now, with little say: enough to hold the whole in place;
  // a drawing that runs into itself that way is held more firmly and tried again)
  const laid = best!.points;
  const local = localDistances(chem, d, steps);
  const held = local.map((row, i) => row.map((x, j) => (x || i === j ? x : Math.hypot(laid[i][0] - laid[j][0], laid[i][1] - laid[j][1]))));
  for (const hold of HOLD) {
    const tidy = relax(laid, held, steps, 4000, (i, j) => (local[i][j] ? 1 : hold)).points;
    if (clash(tidy, chem) <= Math.max(best!.clash, 0.05)) return level(tidy, chem.bonds);
  }
  return level(laid, chem.bonds);
}

/** One piece of what is written at an atom: the element, its hydrogens, their number, or the charge. */
export interface Letter {
  atom: number;
  text: string;
  /** the middle of the piece */
  at: Point;
  /** font size, in the unit of the picture */
  size: number;
}

export interface Depiction {
  width: number;
  height: number;
  atoms: Point[];
  /** the lines of each bond: one, two or three, cut short where an atom is written out */
  bonds: [Point, Point][][];
  /** what is written at the atoms; a carbon with a neighbour has nothing */
  letters: Letter[];
  /** half the width of the shape of a bead */
  reach: number;
  /** for each bead the pairs of atoms its shape runs along; a bead of one atom has that atom twice */
  shapes: [number, number][][];
  /** the middle of each bead, null when there is nothing to put it on */
  centres: (Point | null)[];
  /** where the type of each bead is written: the middle of the text */
  labels: (Point | null)[];
  fontSize: number;
}

/** The lines a bead is drawn along: its bonds, and the shortest links between parts that are not bonded. */
export function beadShape(atoms: readonly number[], bonds: readonly (readonly [number, number])[], points: readonly Point[]): [number, number][] {
  if (atoms.length === 1) return [[atoms[0], atoms[0]]];
  const lines = bonds.filter(([a, b]) => atoms.includes(a) && atoms.includes(b)).map(([a, b]) => [a, b] as [number, number]);
  const group = new Map(atoms.map((a) => [a, a]));
  const root = (a: number): number => (group.get(a) === a ? a : root(group.get(a)!));
  for (const [a, b] of lines) group.set(root(a), root(b));
  while (new Set(atoms.map(root)).size > 1) {
    let best: [number, number] | null = null;
    let least = Infinity;
    for (const a of atoms)
      for (const b of atoms)
        if (root(a) !== root(b)) {
          const far = Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
          if (far < least) {
            least = far;
            best = [a, b];
          }
        }
    lines.push(best!);
    group.set(root(best![0]), root(best![1]));
  }
  return lines;
}

/** Widths of letters and signs in em; close enough for any sans-serif. */
const GLYPH: Record<string, number> = { I: 0.28, F: 0.61, S: 0.67, P: 0.67, O: 0.78, Cl: 0.94, Br: 0.98, Se: 1.2, Si: 0.9, "+": 0.58, "\u2212": 0.58 };
const glyph = (text: string) => GLYPH[text] ?? (/^\d$/.test(text) ? 0.56 : 0.36 + 0.36 * text.length);

/**
 * What is written at the atoms, in letters `size` high: every element but carbon, with its hydrogens on the side where
 * there is room and its charge at the top, as OH, HN or O with a minus. A carbon is written only when it stands alone.
 */
export function atomLetters(chem: Pick<Chem, "atoms" | "nbr" | "q">, points: readonly Point[], size: number): Letter[] {
  const small = 0.7 * size;
  return chem.atoms.flatMap(({ el, nH }, atom): Letter[] => {
    if (el === "C" && chem.nbr[atom].length) return [];
    const [x, y] = points[atom];
    const ways = chem.nbr[atom].map((b) => Math.atan2(points[b][1] - y, points[b][0] - x));
    // how far a direction is from the nearest bond
    const free = (angle: number) => Math.min(Math.PI, ...ways.map((w) => Math.abs(Math.atan2(Math.sin(angle - w), Math.cos(angle - w)))));
    const out: Letter[] = [{ atom, text: el, at: [x, y], size }];
    let [left, right] = [x - 0.5 * glyph(el) * size, x + 0.5 * glyph(el) * size];
    if (nH) {
      const count = nH > 1 ? glyph(String(nH)) * small : 0;
      const wide = glyph("H") * size;
      // beside the element, as a chemist writes OH and HN; above or below it only where bonds leave on both sides
      const [side] = ([[0, 1.3], [Math.PI, 1.2], [Math.PI / 2, 0], [-Math.PI / 2, 0]] as const).map(([angle, liked]) => ({ angle, room: free(angle) + liked })).sort((a, b) => b.room - a.room);
      const [ux, uy] = [Math.round(Math.cos(side.angle)), Math.round(Math.sin(side.angle))];
      const start = ux > 0 ? right : ux < 0 ? left - wide - count : x - 0.5 * wide;
      out.push({ atom, text: "H", at: [start + 0.5 * wide, y + uy * 0.95 * size], size });
      if (count) out.push({ atom, text: String(nH), at: [start + wide + 0.5 * count, y + uy * 0.95 * size + 0.3 * size], size: small });
      if (ux > 0) right += wide + count;
      if (ux < 0) left -= wide + count;
    }
    const q = chem.q[atom];
    if (q) {
      const sign = q > 0 ? "+" : "\u2212";
      const text = Math.abs(q) > 1 ? `${Math.abs(q)}${sign}` : sign;
      const wide = (Math.abs(q) > 1 ? 1.14 : 0.58) * small;
      const onRight = free(-0.45) + 0.2 >= free(Math.PI + 0.45);
      out.push({ atom, text, at: [onRight ? right + 0.55 * wide : left - 0.55 * wide, y - 0.42 * size], size: small });
    }
    return out;
  });
}

/** The lines of every bond: a double bond in a ring has its second line inside, any other has two side by side. They stop `radius` short of an atom that is written out. */
export function bondLines(chem: Chem, atoms: readonly Point[], radius: number): [Point, Point][][] {
  return chem.bonds.map(([i, j], k) => {
    const [a, b] = [atoms[i], atoms[j]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const written = (x: number) => (chem.atoms[x].el === "C" ? 0 : Math.min(radius, 0.4 * l));
    const line = (aside: number, cut = 0): [Point, Point] => {
      const [from, to] = [Math.max(cut, written(i)), l - Math.max(cut, written(j))];
      return [
        [a[0] + ux * from - uy * aside, a[1] + uy * from + ux * aside],
        [a[0] + ux * to - uy * aside, a[1] + uy * to + ux * aside],
      ];
    };
    const order = chem.order[k];
    if (order < 2) return [line(0)];
    const apart = 0.13 * l;
    if (order > 2) return [line(0), line(apart, 0.08 * l), line(-apart, 0.08 * l)];
    const ring = chem.rings.filter((r) => r.includes(i) && r.includes(j)).sort((x, y) => x.length - y.length)[0];
    if (!ring) return [line(apart / 2), line(-apart / 2)];
    const cx = ring.reduce((t, x) => t + atoms[x][0], 0) / ring.length - a[0];
    const cy = ring.reduce((t, x) => t + atoms[x][1], 0) / ring.length - a[1];
    return [line(0), line(ux * cy - uy * cx > 0 ? apart : -apart, 0.14 * l)];
  });
}

const gap = (p: Point, a: Point, b: Point) => {
  const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
};

/**
 * A place for the type of each bead: beside the bead, off its atoms and bonds, off the other beads and off the names
 * that are already there. `reach` is half the width of a bead's shape.
 */
export function placeLabels(
  texts: readonly string[],
  centres: readonly (Point | null)[],
  shapes: readonly (readonly [number, number][])[],
  points: readonly Point[],
  bonds: readonly (readonly [number, number])[],
  box: { width: number; height: number; reach: number; fontSize: number },
): (Point | null)[] {
  const out: (Point | null)[] = texts.map(() => null);
  const middle: Point = [box.width / 2, box.height / 2];
  const order = texts.map((_, k) => k).sort((a, b) => (shapes[b]?.length ?? 0) - (shapes[a]?.length ?? 0) || a - b);
  for (const k of order) {
    const from = centres[k];
    if (!from) continue;
    const halfWidth = 0.31 * box.fontSize * texts[k].length;
    const halfHeight = 0.42 * box.fontSize;
    // the text as five points along its line, each with the size of half a line around it
    const dots = (at: Point) => [-1, 0, 1].map((s) => [at[0] + s * Math.max(0, halfWidth - halfHeight), at[1]] as Point);
    let best: Point = from;
    let least = Infinity;
    const own = shapes[k] ?? [];
    const size = own.length ? Math.max(...own.flat().map((a) => Math.hypot(points[a][0] - from[0], points[a][1] - from[1]))) : 0;
    const within = size + 3.4 * (box.reach + halfWidth) + 2 * box.reach;
    const near = (p: Point) => Math.hypot(p[0] - from[0], p[1] - from[1]) < within;
    const nearPoints = points.filter(near);
    const nearBonds = bonds.filter(([i, j]) => near(points[i]) || near(points[j]));
    const nearShapes = shapes.flatMap((lines, m) => (m === k ? [] : lines.filter(([i, j]) => near(points[i]) || near(points[j]))));
    for (const far of own.length ? [0, 1.1, 1.35, 1.6, 1.9, 2.3, 2.8] : [0])
      for (let a = 0; a < (far ? 16 : 1); a++) {
        const angle = (a * Math.PI) / 8;
        // away from the nearest line of the bead, not from its middle, so that long beads get their name close by
        for (const anchor of far && own.length ? [from, ...own.map(([i, j]) => [(points[i][0] + points[j][0]) / 2, (points[i][1] + points[j][1]) / 2] as Point)] : [from]) {
          const at: Point = [anchor[0] + Math.cos(angle) * far * (box.reach + 0.25 * halfWidth), anchor[1] + Math.sin(angle) * far * (box.reach + 0.1 * halfHeight)];
          let cost = 0;
          if (at[0] < halfWidth + 2 || at[0] > box.width - halfWidth - 2 || at[1] < halfHeight + 2 || at[1] > box.height - halfHeight - 2) cost += 60;
          for (const dot of dots(at)) {
            for (const [i, j] of nearBonds) cost += 9 * Math.max(0, 1 - gap(dot, points[i], points[j]) / (halfHeight + 3));
            for (const q of nearPoints) cost += 14 * Math.max(0, 1 - Math.hypot(dot[0] - q[0], dot[1] - q[1]) / (halfHeight + box.reach * 0.55));
            for (const [i, j] of nearShapes) cost += 5 * Math.max(0, 1 - gap(dot, points[i], points[j]) / (halfHeight + box.reach));
          }
          out.forEach((q, m) => {
            if (!q || m === k) return;
            const wide = halfWidth + 0.31 * box.fontSize * texts[m].length + 4;
            const high = 2 * halfHeight + 3;
            const dx = Math.abs(at[0] - q[0]);
            const dy = Math.abs(at[1] - q[1]);
            if (dx < wide && dy < high) cost += 40 * (1 - dx / wide + 1 - dy / high);
          });
          // close to its own bead, and rather on the outside of the molecule
          const away = own.length ? Math.min(...own.map(([i, j]) => gap(at, points[i], points[j]))) : 0;
          cost += (1.1 * Math.max(0, away - box.reach)) / box.reach;
          cost += 0.25 * (1 - Math.min(1, Math.hypot(at[0] - middle[0], at[1] - middle[1]) / Math.max(1, Math.hypot(...middle))));
          if (cost < least - 1e-9) {
            least = cost;
            best = at;
          }
        }
      }
    out[k] = best;
  }
  return out;
}

/** Everything needed to draw a molecule `width` wide; the height follows from its shape, between `low` and `high` times the width. `flat` holds the places when they are known already. */
export function depict(m: Pick<MoleculeResult, "chem" | "beads" | "xyz"> & { flat?: readonly Point[] | null }, width: number, { low = 0.3, high = 0.75, fontSize = 16, labels = true } = {}): Depiction {
  const flat = m.flat ?? place(m.chem, m.xyz);
  const spread = (c: 0 | 1) => Math.max(...flat.map((q) => q[c])) - Math.min(...flat.map((q) => q[c]));
  // a bond is never longer than a third of the picture, so that ethanol does not fill the page
  const widest = width / 3.2;
  /** the bond length the molecule can have in a frame this size, with `size` letters around it */
  const fits = (size: number) => {
    const margin = labels ? 2.6 * size : width * 0.12;
    const tallest = (high * width - 2 * margin) / Math.max(spread(1), 1e-6);
    return Math.min(widest, tallest, (width - 2 * margin) / Math.max(spread(0), 1e-6));
  };
  // a chemist's drawing has about three letter heights to a bond: the letters grow with the molecule, not with the frame
  let size = fontSize;
  for (let pass = 0; pass < 3; pass++) size = Math.min(1.6 * fontSize, Math.max(0.7 * fontSize, fits(size) / 3.6));
  const length = fits(size);
  const margin = labels ? 2.6 * size : width * 0.12;
  const height = Math.round(Math.min(high * width, Math.max(low * width, spread(1) * length + 2 * margin)));
  const atoms = fit(flat, width, height, margin);
  const drawn = m.chem.bonds.length ? m.chem.bonds.reduce((t, [i, j]) => t + Math.hypot(atoms[i][0] - atoms[j][0], atoms[i][1] - atoms[j][1]), 0) / m.chem.bonds.length : 0;
  // `fit` fills the box; where that would stretch the bonds past what the letters allow, the molecule is drawn smaller
  const shrink = drawn > length && length > 0 ? length / drawn : 1;
  if (shrink < 1) for (const q of atoms) for (const [c, mid] of [[0, width / 2], [1, height / 2]] as const) q[c] = mid + (q[c] - mid) * shrink;
  const bond = drawn * shrink || length;
  const reach = 0.36 * bond;
  const letters = atomLetters(m.chem, atoms, Math.min(1.05 * size, Math.max(0.62 * size, 0.3 * bond)));
  // the name of a bead is a little smaller than the letters of the atoms
  const named = Math.min(1.15 * size, Math.max(0.62 * fontSize, 0.5 * bond));
  const shapes = m.beads.map((b) => (b.atoms.length ? beadShape(b.atoms, m.chem.bonds, atoms) : []));
  const centres = m.beads.map((b) => {
    const list = b.atoms.length ? b.atoms : (b.centreOf ?? []).flatMap((i) => m.beads[i].atoms);
    return list.length ? ([0, 1].map((c) => list.reduce((t, a) => t + atoms[a][c as 0 | 1], 0) / list.length) as Point) : null;
  });
  return {
    width,
    height,
    atoms,
    bonds: bondLines(m.chem, atoms, 0.68 * (letters[0]?.size ?? 0)),
    letters,
    reach,
    shapes,
    centres,
    // the letters that stand beside their atom are in the way of a name like the atoms are
    labels: labels ? placeLabels(m.beads.map((b) => b.type), centres, shapes, [...atoms, ...letters.filter((l) => l.text === "H").map((l) => l.at)], m.chem.bonds, { width, height, reach, fontSize: named }) : centres,
    fontSize: named,
  };
}

/** A small picture of one bead in its molecule, as nothing but lines and letters. */
export interface Thumb {
  width: number;
  height: number;
  bonds: [Point, Point][];
  letters: Letter[];
  /** the lines the bead is drawn along, and half its width */
  shape: [Point, Point][];
  reach: number;
}

/**
 * The bead in its molecule, in a box: all of a small molecule, and of a large one the part around the bead, so that
 * the bonds never get too short to read. `flat` are the places of the atoms in bond lengths.
 */
export function thumb(chem: Chem, flat: readonly Point[], bead: readonly number[], { width = 116, height = 78, bond = 15.5 } = {}): Thumb {
  // room for a letter with its hydrogens at the edge: 13 at the bond length of 15.5, more with longer bonds
  const pad = Math.max(13, 0.9 * bond - 1);
  const [xs, ys] = [flat.map((p) => p[0]), flat.map((p) => p[1])];
  const span = (v: readonly number[]) => Math.max(...v) - Math.min(...v);
  const middle = (v: readonly number[]) => (Math.max(...v) + Math.min(...v)) / 2;
  const whole = Math.min((width - 2 * pad) / Math.max(span(xs), 1e-6), (height - 2 * pad) / Math.max(span(ys), 1e-6));
  // a molecule that fits with bonds a little shorter is shown whole
  const scale = Math.min(bond, Math.max(whole, 0.8 * bond));
  // otherwise the middle of the bead is in the middle of the box, as far as there is molecule on both sides
  const centre = (v: readonly number[], room: number) => {
    const over = span(v) - (room - 2 * pad) / scale;
    if (over <= 0 || !bead.length) return middle(v);
    return Math.min(middle(v) + over / 2, Math.max(middle(v) - over / 2, bead.reduce((t, a) => t + v[a], 0) / bead.length));
  };
  const [cx, cy] = [centre(xs, width), centre(ys, height)];
  const points = flat.map(([x, y]) => [width / 2 + (x - cx) * scale, height / 2 - (y - cy) * scale] as Point);
  const seen = ([x, y]: Point) => x > -scale && x < width + scale && y > -scale && y < height + scale;
  const letters = atomLetters(chem, points, 0.56 * bond).filter((l) => seen(l.at));
  return {
    width,
    height,
    bonds: bondLines(chem, points, 0.4 * bond).flat().filter(([a, b]) => seen(a) || seen(b)),
    letters,
    shape: (bead.length ? beadShape(bead, chem.bonds, points) : []).map(([a, b]) => [points[a], points[b]]),
    reach: 0.38 * scale,
  };
}
