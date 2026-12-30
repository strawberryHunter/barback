/**
 * The frames of an atomistic trajectory that was written as text: a PDB file with several models or a .gro file
 * with several frames, as `gmx trjconv -o traj.pdb` or `-o traj.gro` writes them. Positions are in Angstrom, like
 * everywhere else in Barback; a .gro file is in nm and is converted.
 */
import { cryst1ToBox, lattice, minImage, type Box } from "./backmap/box";

export interface Frames {
  /** atoms in every frame */
  atoms: number;
  /** positions (Angstrom), frame by frame */
  xyz: [number, number, number][][];
  /** the box of each frame (Angstrom): 3 sides for rectangular or 9 GROMACS numbers for triclinic; null where none */
  box: (Box | null)[];
}

function fromPdb(text: string): Frames {
  const xyz: [number, number, number][][] = [];
  const box: (Box | null)[] = [];
  let atoms: [number, number, number][] = [];
  let cell: Box | null = null;
  const close = () => {
    if (!atoms.length) return;
    xyz.push(atoms);
    box.push(cell);
    atoms = [];
  };
  text.split(/\r?\n/).forEach((line, n) => {
    const tag = line.slice(0, 6).trim();
    if (tag === "CRYST1") {
      const [a, b, c, alpha, beta, gamma] = [line.slice(6, 15), line.slice(15, 24), line.slice(24, 33), line.slice(33, 40), line.slice(40, 47), line.slice(47, 54)].map(Number);
      // a box of 1 x 1 x 1 is what programs write when there is none
      if ([a, b, c].every((edge) => Number.isFinite(edge) && edge > 1.5)) {
        cell = cryst1ToBox(a, b, c, Number.isFinite(alpha) ? alpha : 90, Number.isFinite(beta) ? beta : 90, Number.isFinite(gamma) ? gamma : 90);
        lattice(cell);
      } else {
        cell = null;
      }
    } else if (tag === "ATOM" || tag === "HETATM") {
      const p = [line.slice(30, 38), line.slice(38, 46), line.slice(46, 54)].map(Number) as [number, number, number];
      if (p.some((v) => !Number.isFinite(v))) throw new Error(`line ${n + 1}: no position in "${line.trim()}"`);
      atoms.push(p);
    } else if (tag === "ENDMDL" || tag === "END" || tag === "MODEL") close();
  });
  close();
  return { atoms: xyz[0]?.length ?? 0, xyz, box };
}

function fromGro(text: string): Frames {
  const lines = text.split(/\r?\n/);
  const xyz: [number, number, number][][] = [];
  const box: (Box | null)[] = [];
  let at = 0;
  while (at < lines.length) {
    if (!lines[at].trim() && lines.slice(at).every((l) => !l.trim())) break;
    const count = Number(lines[at + 1]?.trim());
    if (!Number.isInteger(count) || count <= 0) throw new Error(`line ${at + 2}: the number of atoms of frame ${xyz.length + 1} is expected here, found "${lines[at + 1] ?? ""}"`);
    if (at + 2 + count >= lines.length) throw new Error(`frame ${xyz.length + 1} stops before its ${count} atoms and its box line`);
    const atoms: [number, number, number][] = [];
    for (let k = 0; k < count; k++) {
      const found = lines[at + 2 + k].slice(20).match(/-?\d*\.\d+/g);
      if (!found || found.length < 3) throw new Error(`line ${at + 3 + k}: no position in "${lines[at + 2 + k].trim()}"`);
      atoms.push([10 * Number(found[0]), 10 * Number(found[1]), 10 * Number(found[2])]);
    }
    const edges = lines[at + 2 + count].trim().split(/\s+/).map(Number);
    if (edges.length !== 3 && edges.length !== 9) throw new Error(`line ${at + 3 + count}: a box line of 3 or 9 numbers is expected here, found "${lines[at + 2 + count].trim()}"`);
    if (!edges.every(Number.isFinite)) throw new Error(`line ${at + 3 + count}: invalid box values in "${lines[at + 2 + count].trim()}"`);
    let cell: Box | null = null;
    if (edges.slice(0, 3).every((edge) => edge > 0)) {
      cell = edges.length === 9 && edges.slice(3).some((v) => Math.abs(v) > 1e-9)
        ? (edges.map((v) => 10 * v) as Box)
        : [10 * edges[0], 10 * edges[1], 10 * edges[2]];
      lattice(cell);
    }
    xyz.push(atoms);
    box.push(cell);
    at += count + 3;
  }
  return { atoms: xyz[0]?.length ?? 0, xyz, box };
}

/** Reads every frame of a trajectory; all frames must hold the same number of atoms. */
export function readFrames(text: string, filename: string): Frames {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const kind = ext === "gro" ? "gro" : ext === "pdb" || ext === "ent" ? "pdb" : /^(ATOM|HETATM|MODEL|CRYST1)/m.test(text) ? "pdb" : null;
  if (!kind) throw new Error(`"${filename}" is not read as a trajectory: give a PDB file with several models or a .gro file with several frames (gmx trjconv -o traj.pdb)`);
  const frames = kind === "gro" ? fromGro(text) : fromPdb(text);
  if (!frames.xyz.length) throw new Error(`"${filename}" holds no frame with atoms`);
  const odd = frames.xyz.findIndex((frame) => frame.length !== frames.atoms);
  if (odd >= 0) throw new Error(`frame ${odd + 1} of "${filename}" has ${frames.xyz[odd].length} atoms, the first one ${frames.atoms}`);
  return frames;
}

/**
 * Puts a molecule that the box cut in pieces together again: walking along the bonds, every atom is moved by
 * whole box edges to the image nearest to the atom it is bonded to. `bonds` are pairs of atoms of `xyz`.
 */
export function makeWhole(xyz: readonly (readonly number[])[], bonds: readonly (readonly [number, number])[], box: readonly number[]): [number, number, number][] {
  const out = xyz.map((p) => [p[0], p[1], p[2]] as [number, number, number]);
  const next = new Map<number, number[]>();
  for (const [i, j] of bonds) {
    next.set(i, [...(next.get(i) ?? []), j]);
    next.set(j, [...(next.get(j) ?? []), i]);
  }
  const lat = lattice(box);
  const seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const queue = [start];
    for (let at = 0; at < queue.length; at++) {
      const i = queue[at];
      for (const j of next.get(i) ?? []) {
        if (seen.has(j)) continue;
        seen.add(j);
        const [dx, dy, dz] = minImage(out[j][0] - out[i][0], out[j][1] - out[i][1], out[j][2] - out[i][2], lat);
        out[j] = [out[i][0] + dx, out[i][1] + dy, out[i][2] + dz];
        queue.push(j);
      }
    }
  }
  return out;
}
