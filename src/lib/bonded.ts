/**
 * Bond lengths and angles of the beads, measured over an atomistic trajectory and set beside what the model has.
 *
 * Every frame is mapped to beads the way the structure was; the distance of two bonded beads (nm) and the angle of
 * three in a row (degrees) are collected over the frames. The topology with these values takes the mean as the
 * length or angle and RT / sd^2 as the force constant: the harmonic potential whose Boltzmann distribution at the
 * temperature of the run has that spread (direct Boltzmann inversion). It is a first estimate, to be checked in a
 * coarse-grained run, and it is only written when it is asked for.
 */
import { distance } from "./geometry";

/** kJ mol^-1 K^-1 */
export const GAS_CONSTANT = 0.0083144626;
/** kJ mol^-1 nm^-2: the stiffest bond of the published Martini 3 Metabolome; a stiffer one would need a shorter time step */
export const BOND_K_MOST = 50000;
/** kJ mol^-1 rad^-2 */
export const ANGLE_K_MOST = 1000;

export interface WrittenTerm {
  kind: "bond" | "constraint";
  /** the two beads, counted from 0 */
  beads: [number, number];
  /** nm */
  length: number;
}

/** The bonds and constraints a topology holds, in the order it lists them. */
export function readBonded(itp: string): WrittenTerm[] {
  const out: WrittenTerm[] = [];
  let section = "";
  itp.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.split(";")[0].trim();
    if (!line) return;
    const head = /^\[\s*(\w+)\s*\]$/.exec(line);
    if (head) {
      section = head[1];
      return;
    }
    if (section !== "bonds" && section !== "constraints") return;
    const [i, j, , length] = line.split(/\s+/).map(Number);
    if (![i, j].every(Number.isInteger) || !Number.isFinite(length)) throw new Error(`line ${n + 1} of the topology is not a ${section === "bonds" ? "bond" : "constraint"} of two beads and a length: "${raw.trim()}"`);
    out.push({ kind: section === "bonds" ? "bond" : "constraint", beads: [i - 1, j - 1], length });
  });
  return out;
}

/** The angle at `b` between `a` and `c`, in degrees. */
export function angle(a: readonly number[], b: readonly number[], c: readonly number[]): number {
  const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const long = Math.hypot(...u) * Math.hypot(...v);
  if (long < 1e-12) throw new Error("two points of an angle are in the same place");
  return (180 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / long)));
}

/**
 * Three beads in a row, the middle one bonded to both others. Where both links are constraints the three are part
 * of a rigid ring frame, whose angle cannot move: those are left out.
 */
export function angleTriples(terms: readonly WrittenTerm[]): [number, number, number][] {
  const next = new Map<number, Map<number, boolean>>();
  for (const t of terms) {
    for (const [i, j] of [t.beads, [t.beads[1], t.beads[0]]]) next.set(i, new Map(next.get(i) ?? [])).get(i)!.set(j, t.kind === "constraint");
  }
  const out: [number, number, number][] = [];
  for (const [middle, links] of [...next].sort((a, b) => a[0] - b[0])) {
    const ends = [...links.keys()].sort((a, b) => a - b);
    for (let p = 0; p < ends.length; p++) for (let q = p + 1; q < ends.length; q++) if (!(links.get(ends[p]) && links.get(ends[q]))) out.push([ends[p], middle, ends[q]]);
  }
  return out;
}

export interface Spread {
  mean: number;
  /** standard deviation of the sample (n - 1); 0 for a single value */
  sd: number;
  min: number;
  max: number;
}

export function spread(values: readonly number[]): Spread {
  if (!values.length) throw new Error("no values to take a mean of");
  const mean = values.reduce((t, v) => t + v, 0) / values.length;
  const sd = values.length > 1 ? Math.sqrt(values.reduce((t, v) => t + (v - mean) ** 2, 0) / (values.length - 1)) : 0;
  return { mean, sd, min: Math.min(...values), max: Math.max(...values) };
}

export interface BondedTerm extends Spread {
  kind: "bond" | "constraint" | "angle";
  /** two beads for a length, three for an angle, counted from 0 */
  beads: number[];
  /** what the model has: the length the topology holds (nm), or the angle in the structure that was opened (degrees) */
  model: number;
}

/**
 * Every bond and constraint of the topology and every angle between them, over the frames. `model` and each frame
 * hold the position of every bead in Angstrom; lengths come out in nm, angles in degrees.
 */
export function measure(written: readonly WrittenTerm[], model: readonly (readonly number[])[], frames: readonly (readonly (readonly number[])[])[]): BondedTerm[] {
  if (!frames.length) throw new Error("the trajectory holds no frame");
  const lengths = written.map((t): BondedTerm => ({ kind: t.kind, beads: [...t.beads], model: t.length, ...spread(frames.map((f) => distance(f[t.beads[0]], f[t.beads[1]]) / 10)) }));
  const angles = angleTriples(written).map(([i, j, k]): BondedTerm => ({ kind: "angle", beads: [i, j, k], model: angle(model[i], model[j], model[k]), ...spread(frames.map((f) => angle(f[i], f[j], f[k]))) }));
  const out = [...lengths, ...angles];
  for (const t of out) if (![t.mean, t.sd, t.model].every(Number.isFinite)) throw new Error(`the ${t.kind} of beads ${t.beads.map((b) => b + 1).join(", ")} has no number: a bead has no position in a frame`);
  return out;
}

/**
 * The force constant of the harmonic potential whose distribution at `temperature` (K) has the spread `sd`:
 * RT / sd^2, in kJ mol^-1 per square of the unit of `sd` (nm for a bond, rad for an angle).
 */
export function forceConstant(sd: number, temperature: number): number {
  if (!(temperature > 0)) throw new Error(`a temperature of ${temperature} K gives no force constant`);
  return sd > 0 ? (GAS_CONSTANT * temperature) / (sd * sd) : Infinity;
}

const num = (n: number, width = 4) => `${n}`.padStart(width);

/**
 * The topology with the measured values: lengths of bonds and constraints become the mean of the trajectory, the
 * force constant of a bond RT / sd^2, and an [ angles ] part is added with the mean and RT / sd^2 of every angle
 * (harmonic, function 1). Force constants above BOND_K_MOST and ANGLE_K_MOST are set to those and named in the notes.
 */
export function refine(itp: string, terms: readonly BondedTerm[], temperature: number, frames: number): { text: string; notes: string[] } {
  const notes: string[] = [];
  const key = (beads: readonly number[]) => beads.join("-");
  const lengths = new Map(terms.filter((t) => t.kind !== "angle").map((t) => [key(t.beads), t]));
  const angles = terms.filter((t) => t.kind === "angle");
  const capped = (k: number, most: number, what: string) => {
    if (k <= most) return k;
    notes.push(`${what} is stiffer than ${most} in the trajectory (${Number.isFinite(k) ? Math.round(k) : "no spread at all"}): written as ${most}`);
    return most;
  };
  const anglePart = angles.length
    ? [
        "[ angles ]",
        "; i    j    k  funct angle  force",
        ...angles.map((t) => {
          const k = capped(forceConstant((t.sd * Math.PI) / 180, temperature), ANGLE_K_MOST, `the angle of beads ${t.beads.map((b) => b + 1).join("-")}`);
          return `${num(t.beads[0] + 1)} ${num(t.beads[1] + 1)} ${num(t.beads[2] + 1)}   1   ${t.mean.toFixed(1)} ${k.toFixed(1)} ; atomistic mean, RT/sd^2 (sd ${t.sd.toFixed(1)} degrees)`;
        }),
        "",
      ]
    : [];
  const out: string[] = [
    `; bond lengths, bond force constants and angles are those of ${frames} frames of an atomistic trajectory at ${temperature} K:`,
    "; the mean, and RT / sd^2 as the force constant (direct Boltzmann inversion). A first estimate: check it in a run.",
  ];
  let section = "";
  let placed = false;
  for (const raw of itp.split(/\r?\n/)) {
    const head = /^\[\s*(\w+)\s*\]/.exec(raw.trim());
    if (head) {
      section = head[1];
      if (!placed && /^(dihedrals|virtual_sites\w*|exclusions)$/.test(section)) {
        out.push(...anglePart);
        placed = true;
      }
    }
    const line = raw.split(";")[0].trim();
    if ((section === "bonds" || section === "constraints") && line && !head) {
      const [i, j, funct] = line.split(/\s+/).map(Number);
      const t = lengths.get(key([i - 1, j - 1]));
      if (!t) throw new Error(`the topology holds a ${section === "bonds" ? "bond" : "constraint"} of beads ${i} and ${j} that was not measured`);
      if (section === "bonds") {
        const k = capped(forceConstant(t.sd, temperature), BOND_K_MOST, `the bond of beads ${i}-${j}`);
        out.push(`${num(i)} ${num(j)}   ${funct}   ${t.mean.toFixed(3)} ${Math.round(k)} ; atomistic mean, RT/sd^2 (sd ${t.sd.toFixed(3)} nm)`);
      } else out.push(`${num(i)} ${num(j)}   ${funct}   ${t.mean.toFixed(3)} ; atomistic mean`);
      continue;
    }
    out.push(raw);
  }
  if (!placed && anglePart.length) out.push(...(out[out.length - 1]?.trim() ? [""] : []), ...anglePart);
  return { text: out.join("\n"), notes };
}

/** One term of a comparison of runs: what the atoms give, and what each coarse-grained run gives. */
export interface Compared {
  kind: BondedTerm["kind"];
  atoms: { mean: number; sd: number };
  model: { mean: number; sd: number };
  measured: { mean: number; sd: number };
}

/**
 * How far one coarse-grained run is from the atoms: the mean, over the lengths (nm) or over the angles (degrees), of
 * the absolute difference of the means or of the standard deviations. Null when there is no such term.
 */
export function apart(terms: readonly Compared[], which: "model" | "measured", angles: boolean, what: "mean" | "sd"): number | null {
  const rows = terms.filter((t) => (t.kind === "angle") === angles);
  if (rows.length === 0) return null;
  return rows.reduce((sum, t) => sum + Math.abs(t[which][what] - t.atoms[what]), 0) / rows.length;
}
