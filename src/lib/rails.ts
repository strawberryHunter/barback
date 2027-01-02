/**
 * Places the names of beads as the labels of a figure: on one line above the molecule and one below it, each joined to
 * its bead, and never on top of each other.
 */
export interface Spot {
  x: number;
  y: number;
  /** the radius of the bead on the screen, px */
  r: number;
  /** how wide its label is, px */
  wide: number;
}
export interface Label {
  /** the middle of the label */
  x: number;
  y: number;
  isAbove: boolean;
}

/** Moves the middles of a row of labels as little as needed, in their order, so that none touch and all stay between `from` and `to`. */
export function spread(wanted: readonly { x: number; wide: number }[], from: number, to: number, gap: number): number[] {
  const x = wanted.map((w) => w.x);
  const n = x.length;
  const need = wanted.reduce((t, w) => t + w.wide, 0) + gap * Math.max(0, n - 1);
  // a row that is too long for the stage closes up evenly, rather than leave it
  const between = need > to - from && n > 1 ? gap - (need - (to - from)) / (n - 1) : gap;
  const apart = (i: number) => (wanted[i - 1].wide + wanted[i].wide) / 2 + between;
  for (let pass = 0; pass < 60; pass++) {
    for (let i = 1; i < n; i++) {
      const short = apart(i) - (x[i] - x[i - 1]);
      if (short > 0) {
        x[i - 1] -= short / 2;
        x[i] += short / 2;
      }
    }
  }
  for (let i = 0; i < n; i++) x[i] = Math.max(x[i], i ? x[i - 1] + apart(i) : from + wanted[0].wide / 2);
  for (let i = n - 1; i >= 0; i--) x[i] = Math.min(x[i], i < n - 1 ? x[i + 1] - apart(i + 1) : to - wanted[n - 1].wide / 2);
  return x;
}

/**
 * A label for every bead, in the order of `spots`. From left to right the beads go in pairs, the higher one of a pair
 * up and the other one down, so that both rows hold as many. The rows stand `away` px off the molecule, on the stage.
 */
export function rails(spots: readonly Spot[], width: number, height: number, { away = 30, edge = 16, gap = 10 } = {}): Label[] {
  if (!spots.length) return [];
  const order = spots.map((_, i) => i).sort((a, b) => spots[a].x - spots[b].x);
  const middle = spots.reduce((t, s) => t + s.y, 0) / spots.length;
  const up = new Set<number>();
  for (let k = 0; k < order.length; k += 2) {
    const [a, b] = [order[k], order[k + 1]];
    if (b === undefined ? spots[a].y <= middle : spots[a].y <= spots[b].y) up.add(a);
    else if (b !== undefined) up.add(b);
  }
  const top = Math.max(edge, Math.min(...spots.map((s) => s.y - s.r)) - away);
  const bottom = Math.min(height - edge, Math.max(...spots.map((s) => s.y + s.r)) + away);
  const out: Label[] = new Array(spots.length);
  for (const isAbove of [true, false]) {
    const row = order.filter((i) => up.has(i) === isAbove);
    const xs = spread(row.map((i) => spots[i]), 4, width - 4, gap);
    row.forEach((i, k) => (out[i] = { x: xs[k], y: isAbove ? top : bottom, isAbove }));
  }
  return out;
}
