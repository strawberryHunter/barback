/** Compares two mappings of the same molecule. Mappings that differ only by the symmetry of the molecule are equal. */
import { isomorphism, refine } from "./graph";
import type { Chem } from "./perceive";
import { atomLabels, type Tile } from "./tiles";

/** The molecule with one extra node per tile, so that graph routines see the mapping. */
function withTiles(c: Chem, tiles: readonly Tile[]): { labels: string[]; nbr: number[][] } {
  const labels = [...atomLabels(c).fine];
  const nbr = c.nbr.map((x) => [...x]);
  const link = (a: number, b: number) => {
    nbr[a].push(b);
    nbr[b].push(a);
  };
  for (const t of tiles) {
    const bead = labels.length;
    labels.push("bead");
    nbr.push([]);
    for (const a of t.atoms) {
      if (!t.shared.includes(a)) link(bead, a);
      else {
        // an edge label "shared" as a node of its own
        labels.push("shared");
        nbr.push([]);
        const s = labels.length - 1;
        link(bead, s);
        link(s, a);
      }
    }
  }
  return { labels, nbr };
}

export function sameMapping(c: Chem, a: readonly Tile[], b: readonly Tile[]): boolean {
  if (a.length !== b.length) return false;
  const x = withTiles(c, a);
  const y = withTiles(c, b);
  return isomorphism(x.labels, x.nbr, y.labels, y.nbr) !== null;
}

/** A number for every tile; tiles that the symmetry of the molecule exchanges have the same one. */
function tileColours(c: Chem, tiles: readonly Tile[]): number[] {
  const labels = atomLabels(c).fine;
  const classes = tiles.map((t) => withTiles(c, [t]));
  // refine all copies together so that the colours are comparable
  const offset: number[] = [];
  const allLabels: string[] = [];
  const allNbr: number[][] = [];
  for (const k of classes) {
    offset.push(allLabels.length);
    const o = allLabels.length;
    allLabels.push(...k.labels);
    allNbr.push(...k.nbr.map((x) => x.map((y) => y + o)));
  }
  const colour = refine(allLabels, allNbr);
  return offset.map((o) => colour[o + labels.length]);
}

/**
 * The partner of every tile of `a` in `b` (its place, or -1), up to the symmetry of the molecule; no tile of `b` is
 * taken twice. Where several are equal, one that `prefer` accepts is taken first.
 */
export function pairTiles(c: Chem, a: readonly Tile[], b: readonly Tile[], prefer: (i: number, j: number) => boolean = () => false): number[] {
  const colour = tileColours(c, [...a, ...b]);
  const partner = new Array<number>(a.length).fill(-1);
  const taken = new Set<number>();
  for (const wanted of [true, false])
    for (let i = 0; i < a.length; i++) {
      if (partner[i] >= 0) continue;
      const j = b.findIndex((_, k) => !taken.has(k) && colour[a.length + k] === colour[i] && (!wanted || prefer(i, k)));
      if (j < 0) continue;
      partner[i] = j;
      taken.add(j);
    }
  return partner;
}

/** Number of tiles of `a` that have a partner in `b`, counting tiles that the symmetry of the molecule exchanges as equal. */
export function commonTiles(c: Chem, a: readonly Tile[], b: readonly Tile[]): number {
  const beadColour = tileColours(c, [...a, ...b]);
  const left = new Map<number, number>();
  for (const k of beadColour.slice(a.length)) left.set(k, (left.get(k) ?? 0) + 1);
  let common = 0;
  for (const k of beadColour.slice(0, a.length)) {
    const n = left.get(k) ?? 0;
    if (n) {
      common++;
      left.set(k, n - 1);
    }
  }
  return common;
}
