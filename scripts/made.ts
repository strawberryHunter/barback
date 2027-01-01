/**
 * The molecules that scripts/make_molecules.py made, and the beads of their published parents that survive the change.
 * scripts/export_mappings.ts trains on those beads and scripts/check_made.ts counts them.
 */
import { readFileSync } from "node:fs";
import { library } from "../src/lib/library";
import { publishedTiles } from "../src/lib/mapping";
import { perceive, type Chem } from "../src/lib/perceive";

/** how many bonds a bead has to keep away from what changed to be taken over from the published model */
export const KEEP_AWAY = 2;

export interface Made {
  id: string;
  how: string;
  parents: number[];
  smiles: string;
  atoms: [string, number, number][];
  bonds: [number, number, number][];
  /** for every atom, the published molecule and the atom it comes from, or null when it is new */
  from: ([number, number] | null)[];
}

export const readMade = (file: string): Made[] => JSON.parse(readFileSync(file, "utf8")) as Made[];

export const chemOfMade = (m: Made): Chem => perceive({ atoms: m.atoms.map(([el, nH]) => ({ el, nH })), bonds: m.bonds.map(([a, b]) => [a, b]) });

/**
 * The beads of the published parents that the change leaves alone: every atom of the bead comes from that parent,
 * no atom of it changed, and none is nearer than KEEP_AWAY bonds to an atom that did.
 */
export function keptBeads(m: Made, chem: Chem): { atoms: number[]; shared: number[] }[] {
  const lib = library();
  const where = new Map<string, number>();
  m.from.forEach((f, i) => f && where.set(`${f[0]}:${f[1]}`, i));
  const changed = new Array<number>(chem.atoms.length).fill(Infinity);
  chem.atoms.forEach((a, i) => {
    const f = m.from[i];
    if (!f) return void (changed[i] = 0);
    const parent = lib[f[0]].chem;
    const mine = chem.nbr[i].map((b) => (m.from[b]?.[0] === f[0] ? m.from[b]![1] : -1)).sort((x, y) => x - y);
    const theirs = [...parent.nbr[f[1]]].sort((x, y) => x - y);
    if (a.nH !== parent.atoms[f[1]].nH || mine.join() !== theirs.join()) changed[i] = 0;
  });
  const queue = changed.flatMap((d, i) => (d === 0 ? [i] : []));
  for (let k = 0; k < queue.length; k++)
    for (const b of chem.nbr[queue[k]])
      if (changed[b] === Infinity) {
        changed[b] = changed[queue[k]] + 1;
        queue.push(b);
      }
  const out: { atoms: number[]; shared: number[] }[] = [];
  for (const parent of new Set(m.from.flatMap((f) => (f ? [f[0]] : [])))) {
    for (const tile of publishedTiles(lib[parent])) {
      if (tile.shared.length) continue; // a bead that shares atoms is left to the model
      const atoms = tile.atoms.map((a) => where.get(`${parent}:${a}`));
      if (atoms.some((i) => i === undefined) || atoms.some((i) => changed[i!] < KEEP_AWAY)) continue;
      out.push({ atoms: (atoms as number[]).sort((x, y) => x - y), shared: [] });
    }
  }
  return out;
}

/**
 * Into how many pieces the bonds, constraints and virtual sites of a topology (.itp) leave its beads: one for a
 * molecule that holds together. GROMACS runs a topology in pieces without a word, and the pieces drift apart.
 */
export function piecesOf(itp: string): number {
  const up = new Map<number, number>();
  const root = (a: number): number => {
    const next = up.get(a);
    if (next === undefined) throw new Error(`the topology names bead ${a}, which its [ atoms ] do not hold`);
    return next === a ? a : root(next);
  };
  const join = (beads: number[]) => beads.forEach((b) => up.set(root(b), root(beads[0])));
  let section = "";
  for (const line of itp.split("\n")) {
    const text = line.replace(/;.*/, "").trim();
    if (!text) continue;
    const head = text.match(/^\[\s*(\S+)\s*\]$/);
    if (head) {
      section = head[1];
      continue;
    }
    const row = text.split(/\s+/).map(Number);
    if (section === "atoms") up.set(row[0], row[0]);
    else if (section === "bonds" || section === "constraints") join(row.slice(0, 2));
    else if (section === "virtual_sites3") join(row.slice(0, 4));
    else if (section === "virtual_sitesn") join([row[0], ...row.slice(2)]); // the second number is the function
  }
  return new Set([...up.keys()].map(root)).size;
}
