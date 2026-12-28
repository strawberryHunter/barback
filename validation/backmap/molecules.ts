/** The test molecules: each with one structure to start from, its beads, and other shapes that have to come out again. */
import { readFileSync, readdirSync } from "node:fs";
import { readMap } from "../../src/lib/backmap/map";
import type { Kind } from "../../src/lib/backmap/place";
import { shapeOf } from "../../src/lib/backmap/shape";
import { beadsOf } from "../../src/lib/backmap/system";

const FOLDER = new URL("./molecules/", import.meta.url).pathname;

export const NAMES = readdirSync(FOLDER).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5));

export interface Known extends Kind {
  /** counted by RDKit */
  stereocentres: number;
  /** nm, three numbers per atom */
  answers: Float64Array[];
}

export function load(name: string): Known {
  const data = JSON.parse(readFileSync(`${FOLDER}${name}.json`, "utf8")) as { elements: string[]; names?: [string, string, number][]; bonds: [number, number][]; stereocentres: number; shapes: number[][] };
  const molecule = {
    name,
    // Only a molecule of several residues says what its atoms are called
    atoms: data.elements.map((element, i) => ({ element, name: data.names?.[i][0] ?? `${element}${i + 1}`, residue: data.names?.[i][1] ?? "MOL", residueNumber: data.names?.[i][2] ?? 1 })),
    bonds: data.bonds,
    positions: Float64Array.from(data.shapes[0]),
  };
  const { beads } = beadsOf(molecule, [readMap(readFileSync(`${FOLDER}${name}.map`, "utf8"))]);
  return { molecule, shape: shapeOf(molecule), beads, stereocentres: data.stereocentres, answers: data.shapes.slice(1).map((shape) => Float64Array.from(shape)) };
}

/** Where the beads of a molecule are when its atoms are at x; nm, moved by `by` along every axis. */
export function beadsAt({ beads }: Pick<Kind, "beads">, x: Float64Array, by = 0): Float64Array {
  return Float64Array.from(beads.flatMap(({ atoms, shares }) => [0, 1, 2].map((axis) => atoms.reduce((sum, a, k) => sum + shares[k] * x[3 * a + axis], 0) + by)));
}
