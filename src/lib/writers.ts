/**
 * The files Barback writes: the mapping as .ndx and .map, the coarse-grained model as .itp and .gro.
 * Positions in the .itp and .gro are nanometre, as GROMACS wants them; everything handed in is Angstrom.
 *
 * Force constants are not fitted here. The ones written are the median of the 90 published Martini 3
 * small-molecule topologies (bonds 17000 kJ mol^-1 nm^-2, quartiles 5000 and 25000; improper dihedrals
 * 100 kJ mol^-1 rad^-2) and the standard 1000000 of a constraint line. Bond lengths and constraint lengths
 * come from the structure that was handed in. Angles and proper dihedrals are left out on purpose: they belong
 * to the distributions of the atomistic run, which Barback compares for you.
 */
import { bridges, components, neighbours } from "./graph";
import { beadBonds, beadPositions, beadWeights, distance, type Mapping } from "./geometry";
import type { Chem } from "./perceive";

export const BOND_K = 17000;
export const IMPROPER_K = 100;
export const CONSTRAINT_K = 1000000;
/** Default mass (u) of a Martini 3 bead by its size. */
export const BEAD_MASS: Record<string, number> = { R: 72, S: 54, T: 36 };

export interface Bead extends Mapping {
  type: string;
  charge: number;
  /** name in the topology, e.g. R1 or C1A */
  name?: string;
  /** the published topology of this molecule writes the bead as a virtual site */
  site?: boolean;
}

/** A bead without a mass of its own: its position follows from other beads. */
export interface VirtualSite {
  /** the bead and the ones it is built from, as numbers in the list of beads */
  bead: number;
  from: number[];
  /** in the plane of three beads, out of their plane, or at the centre of a ring of beads */
  kind: "plane" | "out" | "centre";
}

export interface WriteInput {
  /** residue name of the coarse-grained molecule, at most five characters */
  name: string;
  chem: Chem;
  beads: Bead[];
  /** hydrogens of each heavy atom, as numbers of the atom file */
  hydrogens: number[][];
  /** names of the atoms of the file, for the .ndx and .map */
  atomNames?: string[];
  /** heavy atoms of the file, as numbers (1-based) in the atom file */
  heavyNumbers?: number[];
  /** hydrogens as numbers (1-based), indexed by the atom number of the file, as `hydrogens` holds them */
  hydrogenNumbers?: number[];
  /** position (Angstrom) of every heavy atom, and of the hydrogens indexed as in `hydrogens` */
  xyz?: [number, number, number][];
  hydrogenXyz?: [number, number, number][];
}

const sizeOf = (type: string) => (type.startsWith("S") ? "S" : type.startsWith("T") ? "T" : "R");

/**
 * Name of a bead in the topology, as the published models write them: R for a bead of a ring, otherwise the
 * letter of the heaviest heteroatom it holds (N, O, S, P), otherwise C; then its number.
 */
export function beadName(bead: Bead, index: number, chem: Chem): string {
  if (bead.name) return bead.name;
  if (!bead.atoms.length) return `R${index + 1}`; // a site without atoms sits at the centre of a ring
  if (bead.atoms.some((a) => chem.ring[a] > 0)) return `R${index + 1}`;
  const elements = new Set(bead.atoms.map((a) => chem.atoms[a].el));
  const letter = ["N", "O", "S", "P"].find((el) => elements.has(el)) ?? "C";
  return `${letter}${index + 1}`;
}

/**
 * The frame beads in the order they sit around their ring, so that neighbours in the list are neighbours in the
 * ring: the angle of each around their centre, in the plane of the two directions they spread out in most.
 */
export function orderAround(group: readonly number[], positions: readonly (readonly number[])[]): number[] {
  const centre = [0, 1, 2].map((c) => group.reduce((t, k) => t + positions[k][c], 0) / group.length);
  const rel = group.map((k) => [0, 1, 2].map((c) => positions[k][c] - centre[c]));
  // first axis: the bead furthest from the centre; second: what is left of the next furthest
  const first = rel.reduce((best, v) => (Math.hypot(...v) > Math.hypot(...best) ? v : best), rel[0]);
  const unit = (v: number[]) => {
    const n = Math.hypot(...v);
    return n > 1e-9 ? v.map((x) => x / n) : [0, 0, 0];
  };
  const e1 = unit(first);
  const rest = rel.map((v) => {
    const d = v.reduce((t, x, c) => t + x * e1[c], 0);
    return v.map((x, c) => x - d * e1[c]);
  });
  const e2 = unit(rest.reduce((best, v) => (Math.hypot(...v) > Math.hypot(...best) ? v : best), rest[0]));
  return group
    .map((k, i) => ({ k, a: Math.atan2(rel[i].reduce((t, x, c) => t + x * e2[c], 0), rel[i].reduce((t, x, c) => t + x * e1[c], 0)) }))
    .sort((x, y) => x.a - y.a)
    .map((x) => x.k);
}

/**
 * The rigid ring systems, as groups of beads. The rings of the molecule that share an atom or a side are one system; two
 * rings joined by a single bond -- the two thiophenes of bithiophene, the base and the sugar of a nucleotide -- are two
 * systems that can turn against each other, as the published models write them. A bead belongs to the system that has
 * most of its atoms. One that holds as much of either goes to the smaller one, and bonds tie it to the other.
 */
export function ringSystems(chem: Chem, beads: readonly Bead[]): number[][] {
  const bridge = bridges(chem.nbr);
  const ringAtoms = new Set(chem.ring.flatMap((rings, a) => (rings > 0 ? [a] : [])));
  const rigid = chem.bonds.filter(([a, b]) => ringAtoms.has(a) && ringAtoms.has(b) && !bridge.has(a < b ? `${a}-${b}` : `${b}-${a}`));
  const systems = components(neighbours(chem.atoms.length, rigid), ringAtoms);
  const systemOf = new Map(systems.flatMap((atoms, s) => atoms.map((a): [number, number] => [a, s])));
  const held = beads.map((bead) => {
    const share = new Map<number, number>();
    for (const a of bead.atoms) {
      const s = systemOf.get(a);
      if (s !== undefined) share.set(s, (share.get(s) ?? 0) + (bead.shared.includes(a) ? 0.5 : 1));
    }
    return share;
  });
  const sure = systems.map((_, s) => held.filter((share) => share.size === 1 && share.has(s)).length);
  const groups = systems.map((): number[] => []);
  held.forEach((share, k) => {
    const [first] = [...share].sort((a, b) => b[1] - a[1] || sure[a[0]] - sure[b[0]] || a[0] - b[0]);
    if (first) groups[first[0]].push(k);
  });
  return groups.filter((group) => group.length > 1).sort((a, b) => a[0] - b[0]);
}

/** The three of a group that span the widest triangle: the steadiest plane to build a virtual site on. */
export function widestTriangle(group: readonly number[], positions: readonly (readonly number[])[]): number[] {
  let best: number[] = group.slice(0, 3);
  let area = -1;
  for (const i of group)
    for (const j of group)
      for (const k of group) {
        if (!(i < j && j < k)) continue;
        const u = [0, 1, 2].map((c) => positions[j][c] - positions[i][c]);
        const v = [0, 1, 2].map((c) => positions[k][c] - positions[i][c]);
        const n = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
        if (n > area) {
          area = n;
          best = [i, j, k];
        }
      }
  return best;
}

/**
 * The four beads of a ring system that hold it rigid: the pair that is furthest apart, then the two that are
 * furthest from the line between them. With fewer than four beads in the system, all of them.
 */
export function frameBeads(group: readonly number[], positions: readonly (readonly number[])[]): number[] {
  if (group.length <= 4) return [...group];
  let pair: [number, number] = [group[0], group[1]];
  let best = -1;
  for (const i of group)
    for (const j of group)
      if (i < j && distance(positions[i], positions[j]) > best) {
        best = distance(positions[i], positions[j]);
        pair = [i, j];
      }
  const rest = group.filter((i) => !pair.includes(i));
  const far = rest
    .map((i) => ({ i, d: distance(positions[i], positions[pair[0]]) + distance(positions[i], positions[pair[1]]) }))
    .sort((a, b) => b.d - a.d)
    .slice(0, 2)
    .map((x) => x.i);
  return [...pair, ...far].sort((a, b) => a - b);
}

/** The beads of a ring system that carry its mass: the ones the published topology uses when they are three or four, otherwise the widest four. */
function frameOf(group: readonly number[], beads: readonly Bead[], positions: readonly (readonly number[])[]): number[] {
  const real = group.filter((k) => !beads[k].site);
  if (real.length < group.length && (real.length === 3 || real.length === 4)) {
    const [i, j, k] = widestTriangle(real, positions);
    // half the product of the longest side and the height on it: three beads almost in a line cannot carry a site (Angstrom^2)
    const base = distance(positions[i], positions[j]);
    const along = [0, 1, 2].reduce((t, c) => t + (positions[k][c] - positions[i][c]) * (positions[j][c] - positions[i][c]), 0) / (base || 1);
    const height = Math.sqrt(Math.max(0, distance(positions[i], positions[k]) ** 2 - along ** 2));
    if ((base * height) / 2 > 0.5) return real;
  }
  return frameBeads(group, positions);
}

/** How far a point lies out of the plane of three others (same unit as the positions). */
export function outOfPlane(p: readonly number[], i: readonly number[], j: readonly number[], k: readonly number[]): number {
  const u = [0, 1, 2].map((c) => j[c] - i[c]);
  const v = [0, 1, 2].map((c) => k[c] - i[c]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const length = Math.hypot(...n);
  if (length < 1e-9) throw new Error("three points of a plane are in a line");
  return Math.abs([0, 1, 2].reduce((t, c) => t + (p[c] - i[c]) * n[c], 0)) / length;
}

/**
 * The dihedral angle i-j-k-l in degrees, from -180 to 180, with the sign GROMACS gives it: 0 when i and l lie on the
 * same side of j-k in one plane, 180 when they lie on opposite sides.
 */
export function dihedral(i: readonly number[], j: readonly number[], k: readonly number[], l: readonly number[]): number {
  const sub = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a: readonly number[], b: readonly number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [b1, b2, b3] = [sub(j, i), sub(k, j), sub(l, k)];
  const [n1, n2] = [cross(b1, b2), cross(b2, b3)];
  const axis = Math.hypot(...b2);
  if (axis < 1e-9 || Math.hypot(...n1) < 1e-9 || Math.hypot(...n2) < 1e-9) throw new Error("three points of a dihedral angle are in a line");
  // checked against GROMACS 2024.5: with the other sign a ring folded by 20 degrees starts with 25 kJ/mol in its improper
  return (-Math.atan2(dot(cross(n1, b2), n2) / axis, dot(n1, n2)) * 180) / Math.PI;
}

/**
 * Parameters of a GROMACS virtual_sites3 line that puts `site` at its mapped place from three frame beads:
 * funct 1 (a linear combination, "3") when the site is in their plane, funct 4 ("3out") otherwise.
 */
export function virtualSite3(site: readonly number[], i: readonly number[], j: readonly number[], k: readonly number[]) {
  const u = [0, 1, 2].map((c) => j[c] - i[c]);
  const v = [0, 1, 2].map((c) => k[c] - i[c]);
  const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const r = [0, 1, 2].map((c) => site[c] - i[c]);
  // solve r = a u + b v + c w; the three vectors are a basis unless the frame is a line
  const det =
    u[0] * (v[1] * w[2] - v[2] * w[1]) - v[0] * (u[1] * w[2] - u[2] * w[1]) + w[0] * (u[1] * v[2] - u[2] * v[1]);
  if (Math.abs(det) < 1e-9) throw new Error("the three frame beads of a virtual site are in a line");
  const solve = (col: number[][]) =>
    (col[0][0] * (col[1][1] * col[2][2] - col[1][2] * col[2][1]) -
      col[1][0] * (col[0][1] * col[2][2] - col[0][2] * col[2][1]) +
      col[2][0] * (col[0][1] * col[1][2] - col[0][2] * col[1][1])) /
    det;
  const a = solve([r, v, w]);
  const b = solve([u, r, w]);
  const c = solve([u, v, r]);
  // c has the unit 1/length (Angstrom here); GROMACS wants nm
  // c has the unit 1/length; times the area of the frame triangle it is the distance out of the plane
  const off = Math.abs(c) * Math.hypot(...w);
  return { a, b, c: c * 10, off, planar: off < 0.1 };
}

const fixed = (x: number, n = 3) => x.toFixed(n);

/** The mapping as a GROMACS index file: the groups a martinize/backward run reads, atom numbers 1-based. */
export function writeNdx(input: WriteInput): string {
  const heavy = input.heavyNumbers ?? input.chem.atoms.map((_, i) => i + 1);
  // a bead without shared atoms lists each of its atoms once, as the published index files do
  const out: string[] = [`; ${input.name}: atoms of each Martini 3 bead, written by Barback`];
  input.beads.forEach((bead, k) => {
    if (!bead.atoms.length) return; // a site without atoms is built from other beads, not from atoms
    const scale = bead.shared.length ? 1 : 2;
    const numbers: number[] = [];
    for (const [atom, weight] of beadWeights(bead, input.hydrogens)) {
      const n = atom >= 0 ? heavy[atom] : (input.hydrogenNumbers ?? [])[-atom - 1] ?? -atom;
      for (let w = 0; w < weight / scale; w++) numbers.push(n);
    }
    numbers.sort((a, b) => a - b);
    out.push(`[ ${beadName(bead, k, input.chem)} ]`, numbers.join(" "), "");
  });
  return `${out.join("\n")}\n`;
}

/** The mapping in the .map format of backward and cgbuilder. */
export function writeMap(input: WriteInput): string {
  const names = input.atomNames ?? [];
  const heavy = input.heavyNumbers ?? input.chem.atoms.map((_, i) => i + 1);
  const beadOf = new Map<number, string[]>();
  input.beads.forEach((bead, k) => {
    const name = beadName(bead, k, input.chem);
    for (const [atom] of beadWeights(bead, input.hydrogens)) {
      const n = atom >= 0 ? heavy[atom] : (input.hydrogenNumbers ?? [])[-atom - 1] ?? -atom;
      beadOf.set(n, [...(beadOf.get(n) ?? []), name]);
    }
  });
  const rows = [...beadOf.keys()].sort((a, b) => a - b).map((n) => `${n}\t${names[n - 1] ?? `A${n}`}\t${beadOf.get(n)!.join(" ")}`);
  return [
    `; ${input.name}: atom to bead map, written by Barback`,
    "[ to ]",
    "martini",
    "",
    "[ martini ]",
    input.beads.map((b, k) => beadName(b, k, input.chem)).join(" "),
    "",
    "[ atoms ]",
    ...rows,
    "",
  ].join("\n");
}

/** The coarse-grained structure as a .gro file (nanometre), one residue, box 5 nm around the molecule. */
export function writeGro(input: WriteInput, positions: readonly (readonly number[])[]): string {
  const name = input.name.slice(0, 5);
  const lines = [`${input.name} mapped to Martini 3 by Barback`, `${positions.length}`.padStart(5)];
  positions.forEach((p, k) => {
    const bead = beadName(input.beads[k], k, input.chem);
    lines.push(`${"1".padStart(5)}${name.padEnd(5)}${bead.slice(0, 5).padStart(5)}${`${k + 1}`.padStart(5)}${p.map((v) => (v / 10).toFixed(3).padStart(8)).join("")}`);
  });
  const span = [0, 1, 2].map((c) => Math.max(...positions.map((p) => p[c])) - Math.min(...positions.map((p) => p[c])));
  lines.push(span.map((s) => (s / 10 + 5).toFixed(5).padStart(10)).join(""));
  return `${lines.join("\n")}\n`;
}

export interface Topology {
  text: string;
  notes: string[];
  /** the beads that are written as virtual sites */
  sites: VirtualSite[];
}

/**
 * The coarse-grained topology. Beads of a ring system are held by constraints and improper dihedrals, with the
 * beads that are not part of the frame written as virtual sites; everything else is held by bonds.
 */
export function writeItp(input: WriteInput, positions: readonly (readonly number[])[]): Topology {
  const { chem, beads } = input;
  const notes: string[] = [];
  const name = input.name.slice(0, 5);
  const label = (k: number) => beadName(beads[k], k, chem);
  const nm = (i: number, j: number) => distance(positions[i], positions[j]) / 10;
  const systems = ringSystems(chem, beads);
  const frames = systems.map((group) => frameOf(group, beads, positions));
  const site = new Map<number, { from: number[]; a: number; b: number; c: number; planar: boolean }>();
  systems.forEach((group, s) => {
    const frame = frames[s];
    for (const k of group) {
      if (frame.includes(k)) continue;
      const three = widestTriangle(frame, positions);
      const p = virtualSite3(positions[k], positions[three[0]], positions[three[1]], positions[three[2]]);
      site.set(k, { from: three, ...p });
      if (p.off >= 0.5) notes.push(`${label(k)} lies ${(p.off / 10).toFixed(3)} nm out of the plane of ${three.map(label).join(", ")}: it is written as a 3out virtual site`);
    }
  });
  // mass: a ring system carries its whole mass on the frame beads, the virtual sites none
  const mass = new Map<number, number>();
  systems.forEach((group, s) => {
    const total = group.reduce((t, k) => t + BEAD_MASS[sizeOf(beads[k].type)], 0);
    const frame = frames[s].filter((k) => !site.has(k));
    for (const k of group) mass.set(k, site.has(k) ? 0 : Math.round((100 * total) / frame.length) / 100);
  });
  // a bead with no atoms of its own sits at the centre of geometry of the beads it marks, as the published
  // models write the middle of a sugar or of a ring system: a virtual site of its own, without mass
  const centres: [number, number[]][] = [];
  beads.forEach((bead, k) => {
    if (bead.atoms.length) return;
    const from = bead.centreOf ?? [];
    if (from.length >= 2) {
      centres.push([k, [...from]]);
      mass.set(k, 0);
    } else notes.push(`${label(k)} holds no atoms and marks no other beads: it is written without a position and has to be placed by hand`);
  });
  const atoms = beads.map((bead, k) => {
    const m = mass.get(k);
    return `${`${k + 1}`.padStart(4)}  ${bead.type.padEnd(6)} 1   ${name.padEnd(5)} ${label(k).padEnd(5)} ${`${k + 1}`.padStart(3)}  ${bead.charge.toFixed(1).padStart(5)}${m === undefined ? "" : `  ${m.toFixed(1).padStart(6)}`}`;
  });
  const inSystem = new Map<number, number>();
  systems.forEach((group, s) => group.forEach((k) => inSystem.set(k, s)));
  const bonds: string[] = [];
  const constraints: string[] = [];
  /** beads that something holds in place: a bond, a constraint, or a line that builds them from other beads */
  const held = new Set<number>([...site.keys(), ...centres.map(([k]) => k)]);
  for (const [i, j] of beadBonds(beads, chem.bonds)) {
    const together = inSystem.get(i) !== undefined && inSystem.get(i) === inSystem.get(j);
    // inside its ring system a virtual site is built from the frame; a bead outside is bonded to it like to any other
    if (together && (site.has(i) || site.has(j))) continue;
    held.add(i);
    held.add(j);
    const line = `${`${i + 1}`.padStart(4)} ${`${j + 1}`.padStart(4)}   1   ${fixed(nm(i, j))}`;
    if (together) constraints.push(`${line} ${CONSTRAINT_K} ; mapped`);
    else bonds.push(`${line} ${BOND_K} ; mapped, refine against the atomistic distribution`);
  }
  // a ring frame of four: the four sides, one diagonal, and an improper dihedral that keeps its fold
  const impropers: string[] = [];
  frames.forEach((frame, s) => {
    const real = orderAround(frame.filter((k) => !site.has(k)), positions);
    const listed = new Set(constraints.map((line) => line.trim().split(/\s+/).slice(0, 2).join("-")));
    const keep: [number, number][] = [];
    for (let a = 0; a < real.length; a++) for (let b = a + 1; b < real.length; b++) keep.push([real[a], real[b]]);
    // four beads: the four sides and one diagonal fix the two triangles, the improper holds the angle between them,
    // 0 for a flat ring and the mapped angle for a folded one. All six distances as constraints would make four
    // triangles that share every side, which LINCS does not solve: such a ring gave constraint warnings from the
    // first steps of a run.
    const four = real.length === 4;
    const flat = four && outOfPlane(positions[real[3]], positions[real[0]], positions[real[1]], positions[real[2]]) < 0.5;
    const drop = four ? `${real[1]}-${real[3]}` : "";
    const has = (i: number, j: number) => listed.has(`${i + 1}-${j + 1}`) || listed.has(`${j + 1}-${i + 1}`);
    for (const [i, j] of keep) {
      if (has(i, j) || `${i}-${j}` === drop || `${j}-${i}` === drop) continue;
      listed.add(`${i + 1}-${j + 1}`);
      held.add(i);
      held.add(j);
      constraints.push(`${`${i + 1}`.padStart(4)} ${`${j + 1}`.padStart(4)}   1   ${fixed(nm(i, j))} ${CONSTRAINT_K} ; ring ${s + 1}, mapped`);
    }
    if (flat) impropers.push(`${real.map((k) => `${k + 1}`.padStart(4)).join(" ")}   2   ${0}   ${IMPROPER_K} ; keeps ring ${s + 1} flat`);
    else if (four) {
      const fold = dihedral(positions[real[0]], positions[real[1]], positions[real[2]], positions[real[3]]);
      impropers.push(`${real.map((k) => `${k + 1}`.padStart(4)).join(" ")}   2   ${fold.toFixed(1)}   ${IMPROPER_K} ; keeps the fold of ring ${s + 1}, mapped`);
      notes.push(`the four beads of ring ${s + 1} are not in one plane: they are held by five constraints and an improper dihedral at the mapped angle of ${fold.toFixed(1)} degrees`);
    }
  });
  const siteLines = [...site.entries()].map(([k, p]) =>
    p.planar
      ? `${`${k + 1}`.padStart(4)} ${p.from.map((i) => `${i + 1}`.padStart(4)).join(" ")}   1   ${fixed(p.a, 4)} ${fixed(p.b, 4)}`
      : `${`${k + 1}`.padStart(4)} ${p.from.map((i) => `${i + 1}`.padStart(4)).join(" ")}   4   ${fixed(p.a, 4)} ${fixed(p.b, 4)} ${fixed(p.c, 4)}`,
  );
  const planar = siteLines.filter((_, i) => [...site.values()][i].planar);
  const out: string[] = [
    `;;;;;; ${input.name.toUpperCase()}`,
    ";",
    "; Martini 3 model written by Barback. Bead types and the mapping come from the published models of",
    "; similar molecules; lengths come from the structure you handed in. Check them before you use this.",
    ";",
    "; Angles and proper dihedrals are not written: take them from the distributions of your atomistic run.",
    ";",
    "[ moleculetype ]",
    "; molname    nrexcl",
    `  ${name.padEnd(10)} 1`,
    "",
    "[ atoms ]",
    "; nr type resnr residue atom cgnr charge mass",
    ...atoms,
    "",
  ];
  if (bonds.length) out.push("[ bonds ]", "; i    j  funct length  force", ...bonds, "");
  if (constraints.length) out.push("[ constraints ]", "; i    j  funct length", ...constraints.map((l) => l.replace(` ${CONSTRAINT_K} `, " ")), "");
  if (impropers.length) out.push("[ dihedrals ]", "; improper: i j k l funct angle force", ...impropers, "");
  if (planar.length) out.push("[ virtual_sites3 ]", "; site from       funct a b", ...planar, "");
  const out3 = siteLines.filter((l) => !planar.includes(l));
  if (out3.length) out.push("[ virtual_sites3 ]", "; site from       funct a b c (3out)", ...out3, "");
  if (centres.length) out.push("[ virtual_sitesn ]", "; site funct from (funct 1 = centre of geometry)", ...centres.map(([k, from]) => `${`${k + 1}`.padStart(4)}   1   ${from.map((i) => `${i + 1}`.padStart(4)).join(" ")}`), "");
  // GROMACS excludes the first bead of a line from every other bead on it, so a group of n needs n-1 lines
  const exclusions: string[] = [];
  for (const group of systems) for (let i = 0; i + 1 < group.length; i++) exclusions.push(group.slice(i).map((k) => k + 1).join(" "));
  for (const [k, from] of centres) exclusions.push([k + 1, ...from.map((i) => i + 1)].join(" "));
  if (exclusions.length) out.push("[ exclusions ]", "; the beads of a ring system do not see each other", ...exclusions, "");
  if (constraints.length) notes.push("constraint lines carry no force constant: a number there is read as the B-state length in a free-energy run");
  // a bead in no bond, no constraint and no virtual site would fly off, and grompp does not complain about it
  if (beads.length > 1) for (let k = 0; k < beads.length; k++) if (!held.has(k)) notes.push(`nothing holds ${label(k)} in place: it is in no bond, no constraint and no virtual site`);
  const sites: VirtualSite[] = [
    ...[...site.entries()].map(([bead, p]): VirtualSite => ({ bead, from: p.from, kind: p.planar ? "plane" : "out" })),
    ...centres.map(([bead, from]): VirtualSite => ({ bead, from, kind: "centre" })),
  ].sort((a, b) => a.bead - b.bead);
  return { text: `${out.join("\n")}\n`, notes, sites };
}

/** Everything Barback knows about the molecule, for people who want to read it with a script. */
export function writeJson(data: unknown): string {
  return `${JSON.stringify(data, null, 1)}\n`;
}

export { beadPositions };
