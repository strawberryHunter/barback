/** The first look at a molecule in the arched niche of the back bar. Lengths of the molecule are nm, those of the stage pixels. */
import { projectParams } from "./render3d";
import { span } from "./scene3d";

/** Yaw (radians) at which the molecule lies broadside: the turn that shows it at its widest. */
export function broadside(positions: Float32Array, middle: readonly number[]): number {
  let best = 0;
  let widest = -1;
  for (let k = 0; k < 60; k++) {
    const yaw = (k * Math.PI) / 60;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const x = c * (positions[i] - middle[0]) + s * (positions[i + 2] - middle[2]);
      low = Math.min(low, x);
      high = Math.max(high, x);
    }
    if (high - low > widest + 1e-6) {
      widest = high - low;
      best = yaw;
    }
  }
  return best;
}

/**
 * The view a molecule starts with: broadside, and drawn back as far as it takes for every ball to stay inside the
 * arch through a whole turn. The arch is a half circle over the width of the stage, touching its upper edge.
 * `radius` is that of each point and `pad` what the scene adds to its reach, both in nm.
 */
export function nicheView(
  positions: Float32Array,
  radius: (i: number) => number,
  { width, height, pitch, wanted, pad }: { width: number; height: number; pitch: number; wanted: number; pad: number },
): { yaw: number; pitch: number; zoom: number } {
  const n = positions.length / 3;
  const { middle, reach } = span(positions, Uint32Array.from({ length: n }, (_, i) => i));
  const [cp, sp] = [Math.cos(pitch), Math.abs(Math.sin(pitch))];
  const half = Math.max(1, width) / 2;
  const top = Math.max(1, height) / 2;
  const margin = 10;
  /** px from the middle of the stage, up being positive: whether a ball there is inside the arch */
  const inside = (x: number, y: number, r: number) =>
    y - r >= margin - top && x + r <= half - margin && (y <= top - half || Math.hypot(x, y - (top - half)) + r <= half - margin);
  const fits = (zoom: number) => {
    const { unit } = projectParams(width, height, reach + pad, zoom);
    for (let i = 0; i < n; i++) {
      const out = Math.hypot(positions[3 * i] - middle[0], positions[3 * i + 2] - middle[2]) * unit;
      const y = (positions[3 * i + 1] - middle[1]) * cp * unit;
      const r = radius(i) * unit;
      // through a turn a point passes the side at its own height, and the front and the back lower and higher
      if (!inside(out, y, r) || !inside(0, y + sp * out, r) || !inside(0, y - sp * out, r)) return false;
    }
    return true;
  };
  let zoom = wanted;
  while (zoom > 0.3 && !fits(zoom)) zoom *= 0.98;
  return { yaw: broadside(positions, middle), pitch, zoom };
}
