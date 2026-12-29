/**
 * The drawing behind the first screen, in the picture of the name: the back bar, as someone sees it who has just come
 * in. Shelves of bottles and glasses stand out of focus behind the page, and lights glow slowly in front of them.
 * (A barback is the one who keeps those shelves full.) Only the shapes and the arithmetic are here, so that they can
 * be tested without a canvas. Lengths are in px.
 */

/** The bead families the bottles are tinted by: keys of FAMILY in colours.ts. */
export type Tint = "P" | "N" | "C" | "Q";

export interface Vessel {
  kind: "bottle" | "martini" | "tumbler";
  /** the middle of its foot along the shelf */
  x: number;
  width: number;
  height: number;
  tint: Tint;
}

/** A small seeded generator (mulberry32), so that the same seed draws the same backdrop. Numbers are in [0, 1). */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Amber first, as most of what stands on a bar is; these are the colours of the apolar, intermediate, polar and charged beads. */
const TINTS: Tint[] = ["C", "C", "C", "N", "P", "Q"];

/**
 * One shelf of the back bar from its left end to `width` px: bottles of several heights with a glass here and there,
 * standing next to each other with small gaps and now and then a wide one. `unit` px is the height of a usual bottle.
 */
export function shelf(random: () => number, width: number, unit: number): Vessel[] {
  if (!(width > 0) || !(unit > 0)) throw new Error(`a shelf needs a length and a bottle height: ${width} px, ${unit} px`);
  const row: Vessel[] = [];
  let edge = -random() * unit * 0.3;
  while (edge < width) {
    const pick = random();
    const kind = pick < 0.64 ? "bottle" : pick < 0.84 ? "martini" : "tumbler";
    const size =
      kind === "bottle"
        ? { width: (0.26 + random() * 0.1) * unit, height: (0.8 + random() * 0.38) * unit }
        : kind === "martini"
          ? { width: 0.5 * unit, height: 0.62 * unit }
          : { width: 0.34 * unit, height: 0.4 * unit };
    row.push({ kind, x: edge + size.width / 2, ...size, tint: TINTS[Math.floor(random() * TINTS.length)] });
    edge += size.width + (0.07 + random() * 0.3) * unit + (random() < 0.16 ? 0.8 * unit : 0);
  }
  return row;
}

/**
 * The outline of a vessel as corners, with the middle of its foot at (0, 0) and y pointing up: a bottle with shoulders
 * and a neck, a martini glass on its stem, or a tumbler that widens a little to the top.
 */
export function silhouette({ kind, width: w, height: h }: Pick<Vessel, "kind" | "width" | "height">): [number, number][] {
  if (kind === "bottle") return [[-w / 2, 0], [w / 2, 0], [w / 2, 0.58 * h], [0.15 * w, 0.74 * h], [0.15 * w, h], [-0.15 * w, h], [-0.15 * w, 0.74 * h], [-w / 2, 0.58 * h]];
  if (kind === "martini") return [[-0.3 * w, 0], [0.3 * w, 0], [0.3 * w, 0.03 * h], [0.03 * w, 0.06 * h], [0.03 * w, 0.52 * h], [w / 2, h], [-w / 2, h], [-0.03 * w, 0.52 * h], [-0.03 * w, 0.06 * h], [-0.3 * w, 0.03 * h]];
  return [[-0.42 * w, 0], [0.42 * w, 0], [w / 2, h], [-w / 2, h]];
}

/**
 * How bright a light is at `time` s, from 0 (dimmest) to 1 (brightest): it swells and fades once every `period` s,
 * `ahead` s before the others, and lingers at both ends.
 */
export function glow(time: number, period: number, ahead = 0): number {
  if (!(period > 0)) throw new Error(`a light needs a time to swell and fade in: ${period} s`);
  const wave = 0.5 - 0.5 * Math.cos((2 * Math.PI * (time + ahead)) / period);
  return wave * wave * (3 - 2 * wave);
}
