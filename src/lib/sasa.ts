/**
 * Solvent accessible surface area by the method of Shrake and Rupley (J. Mol. Biol. 1973, 79, 351): points are
 * spread over the sphere of every atom and the ones no other atom covers are counted.
 *
 * Lengths are nanometre here, as in GROMACS. The probe is 0.191 nm by default, the radius Martini water is
 * given when an atomistic and a coarse-grained surface are compared (gmx sasa -probe 0.191).
 */

/** Van der Waals radii (nm) of the atoms, the values GROMACS uses in its own vdwradii.dat. */
export const ATOM_RADIUS: Record<string, number> = {
  H: 0.109, C: 0.175, N: 0.161, O: 0.156, F: 0.144, P: 0.18, S: 0.179, Cl: 0.174, Br: 0.185, I: 0.2,
  Na: 0.136, Mg: 0.118, K: 0.176, Ca: 0.148, Fe: 0.144, Cu: 0.14, Zn: 0.139, Se: 0.19, Si: 0.21, B: 0.17,
};

/** Radii (nm) of the Martini 3 beads by size: regular, small and tiny. */
export const BEAD_RADIUS: Record<string, number> = { R: 0.264, S: 0.23, T: 0.191 };

export const DEFAULT_PROBE = 0.191;

export function atomRadius(element: string): number {
  const r = ATOM_RADIUS[element];
  if (r === undefined) throw new Error(`no van der Waals radius for element ${element}`);
  return r;
}

export function beadRadius(type: string): number {
  return BEAD_RADIUS[type.startsWith("S") ? "S" : type.startsWith("T") ? "T" : "R"];
}

/** `n` points spread evenly over the unit sphere (Fibonacci spiral). */
export function spherePoints(n: number): [number, number, number][] {
  if (n < 1) throw new Error(`a sphere needs at least one point, not ${n}`);
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: n }, (_, i) => {
    const z = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const a = golden * i;
    return [r * Math.cos(a), r * Math.sin(a), z] as [number, number, number];
  });
}

export interface SasaResult {
  /** area of each atom (nm^2) */
  perAtom: number[];
  /** the sum (nm^2) */
  total: number;
}

/**
 * Areas of the atoms at `xyz` (nm) with the radii `radius` (nm). `points` is how many points each sphere gets;
 * more points means a finer answer and more work (gmx sasa uses 24 by default and up to 4800).
 */
export function sasa(xyz: readonly (readonly number[])[], radius: readonly number[], probe = DEFAULT_PROBE, points = 960): SasaResult {
  const n = xyz.length;
  if (radius.length !== n) throw new Error(`${n} positions but ${radius.length} radii`);
  const sphere = spherePoints(points);
  const grown = radius.map((r) => r + probe);
  const reach = Math.max(0, ...grown) * 2;
  // a grid of neighbours, so that every atom only looks at the ones that can touch it
  const cell = Math.max(reach, 1e-6);
  const key = (p: readonly number[]) => `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`;
  const grid = new Map<string, number[]>();
  xyz.forEach((p, i) => {
    const k = key(p);
    grid.set(k, [...(grid.get(k) ?? []), i]);
  });
  const perAtom = xyz.map((p, i) => {
    const near: number[] = [];
    const [cx, cy, cz] = [0, 1, 2].map((c) => Math.floor(p[c] / cell));
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (j === i) continue;
            const d = Math.hypot(p[0] - xyz[j][0], p[1] - xyz[j][1], p[2] - xyz[j][2]);
            if (d < grown[i] + grown[j]) near.push(j);
          }
    let open = 0;
    for (const s of sphere) {
      const q = [p[0] + grown[i] * s[0], p[1] + grown[i] * s[1], p[2] + grown[i] * s[2]];
      let covered = false;
      for (const j of near) {
        const d2 = (q[0] - xyz[j][0]) ** 2 + (q[1] - xyz[j][1]) ** 2 + (q[2] - xyz[j][2]) ** 2;
        if (d2 < grown[j] * grown[j]) {
          covered = true;
          break;
        }
      }
      if (!covered) open++;
    }
    return (4 * Math.PI * grown[i] * grown[i] * open) / sphere.length;
  });
  return { perAtom, total: perAtom.reduce((t, a) => t + a, 0) };
}
