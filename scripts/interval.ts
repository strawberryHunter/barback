/**
 * The 95 % interval of a share, by resampling whole molecules: beads of one molecule are right or wrong together, so
 * they must not be counted as independent. Seeded, so that the same rows always give the same interval.
 */
export interface Share {
  right: number;
  of: number;
}

/** The share of `rows` in %, and where it lies in the middle 95 % of `times` samples of as many molecules, drawn with replacement. */
export function interval(rows: readonly Share[], times = 10000): { value: number; low: number; high: number } {
  const total = rows.reduce((t, r) => t + r.of, 0);
  if (total <= 0) throw new Error(`an interval needs something that was counted, and ${rows.length} rows count nothing`);
  let seed = 20270102;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const shares: number[] = [];
  for (let t = 0; t < times; t++) {
    let right = 0;
    let of = 0;
    for (let k = 0; k < rows.length; k++) {
      const row = rows[Math.floor(random() * rows.length)];
      right += row.right;
      of += row.of;
    }
    if (of > 0) shares.push((100 * right) / of);
  }
  shares.sort((a, b) => a - b);
  const at = (part: number) => Math.round(10 * shares[Math.round(part * (shares.length - 1))]) / 10;
  return { value: Math.round((1000 * rows.reduce((t, r) => t + r.right, 0)) / total) / 10, low: at(0.025), high: at(0.975) };
}
