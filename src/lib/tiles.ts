/**
 * Tiles: connected groups of heavy atoms that could be one bead. An atom can be shared by two beads and then
 * counts half in each. Every tile has four keys, from specific to general, under which the published models are counted.
 */
import type { Chem } from "./perceive";

export interface Tile {
  /** heavy atoms, ascending */
  atoms: number[];
  /** the ones shared with another bead, ascending */
  shared: number[];
}

export interface TileKeys {
  /** fragment with everything up to three bonds away from each of its atoms */
  wide: number;
  /** fragment with the kind of every neighbour atom around it */
  env: number;
  /** fragment alone: elements, hydrogens, charges, aromatic and ring flags, bonds, shared atoms */
  frag: number;
  /** size, ring state and the kind of bonds it cuts */
  shape: string;
}

/** Largest bead in heavy atoms. The largest published one is dimethylacetamide with 6. */
export const MAX_ATOMS = 6;
/** No published bead shares more atoms than this. */
export const MAX_SHARED = 2;

function hashText(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return mix(h);
}

function mix(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export interface AtomLabels {
  /** element, hydrogens, double bonds or aromatic, ring, charge */
  fine: string[];
  /** element, aromatic or double-bonded, charge */
  coarse: string[];
}

/**
 * Labels that do not depend on the resonance form: both oxygens of a carboxylate are "m", all nitrogens of a
 * guanidinium "p", the free oxygens of a phosphate "m", both oxygens of a nitro group "m", and both nitrogens of a
 * protonated imidazole or amidine in an aromatic ring "p". Which atom of such a pair was drawn with the charge and
 * which with the double bond depends on nothing but the order the atoms came in, so the labels must not see it.
 */
export function atomLabels(c: Chem): AtomLabels {
  const charge = c.q.map((q) => (q > 0 ? "+".repeat(q) : q < 0 ? "-".repeat(-q) : ""));
  c.atoms.forEach((a, i) => {
    if (a.el === "O" && c.nbr[i].length === 1 && a.nH === 0) {
      const x = c.nbr[i][0];
      // a carboxylate or phosphate (the neighbour carries no positive charge), or a nitro group (the nitrogen does)
      const free = c.nbr[x].some((o) => c.atoms[o].el === "O" && c.q[o] < 0);
      const nitro = c.atoms[x].el === "N" && c.q[x] > 0 && c.nbr[x].filter((o) => c.atoms[o].el === "O" && c.nbr[o].length === 1 && c.atoms[o].nH === 0).length === 2;
      // an amide or imide anion: O=C-N(-)-C=O, where the charge is over the oxygens and the nitrogen between them
      const amide = c.nbr[x].some((n) => c.atoms[n].el === "N" && c.atoms[n].nH === 0 && (c.q[n] < 0 || c.nbr[n].some((y) => y !== x && c.nbr[y].some((o) => c.atoms[o].el === "O" && c.nbr[o].length === 1 && c.atoms[o].nH === 0 && c.q[o] < 0))));
      if ((free || (amide && c.q[i] <= 0)) && (c.q[x] <= 0 || nitro)) charge[i] = "m";
    }
    if (a.el === "N" && !c.aromatic[i]) {
      const amidinium = c.nbr[i].some((x) => c.atoms[x].el === "C" && !c.aromatic[x] && c.pi[x] === 1 && c.nbr[x].some((n) => c.atoms[n].el === "N" && c.q[n] > 0 && c.pi[n] === 1));
      if (amidinium) charge[i] = "p";
    }
    if (a.el === "N" && c.aromatic[i]) {
      // N-C=N+ in an aromatic ring: the two nitrogens hold the same hydrogens and share the charge between them
      const shared = c.nbr[i].some((x) => c.atoms[x].el === "C" && c.aromatic[x] && c.nbr[x].some((n) => n !== i && c.atoms[n].el === "N" && c.aromatic[n] && c.atoms[n].nH === a.nH && (c.q[n] > 0 || c.q[i] > 0)));
      if (shared) charge[i] = "p";
    }
  });
  const kind = (i: number) => (c.aromatic[i] ? "a" : charge[i] === "p" || charge[i] === "m" ? "" : "=".repeat(c.pi[i]));
  return {
    fine: c.atoms.map((a, i) => `${a.el}${a.nH}${kind(i)}${c.ring[i] ? "r" : ""}${charge[i]}`),
    coarse: c.atoms.map((a, i) => `${a.el}${kind(i)}${charge[i]}`),
  };
}

/** Key of a labelled fragment that does not depend on the atom order (Weisfeiler-Lehman, exact at this size). */
function fragmentKey(c: Chem, tile: Tile, label: (atom: number) => number): number {
  const at = tile.atoms;
  const n = at.length;
  let a = at.map((x) => mix(label(x) ^ (tile.shared.includes(x) ? 0x5bd1e995 : 0)));
  let b = a.map((h) => mix(h ^ 0x9e3779b9));
  const nbr = at.map((x) => c.nbr[x].map((y) => at.indexOf(y)).filter((k) => k >= 0));
  for (let r = 1; r < n; r++) {
    const na = a.map((h, i) => mix(Math.imul(h, 31) + nbr[i].reduce((t, j) => (t + mix(a[j] ^ 0x2545f491)) | 0, 0)));
    const nb = b.map((h, i) => mix(Math.imul(h, 37) + nbr[i].reduce((t, j) => (t + mix(b[j] ^ 0x6c078965)) | 0, 0)));
    a = na;
    b = nb;
  }
  const ha = mix(a.reduce((t, h) => (t + h) | 0, n));
  const hb = mix(b.reduce((t, h) => (t + h) | 0, n));
  return ha * 0x200000 + (hb >>> 11); // 53 bits
}

export class TileMaker {
  private readonly fine: number[];
  private readonly coarseHash: number[];
  private readonly wide: number[];

  constructor(
    readonly chem: Chem,
    readonly labels: AtomLabels = atomLabels(chem),
  ) {
    this.fine = this.labels.fine.map(hashText);
    this.coarseHash = this.labels.coarse.map((t) => mix(hashText(t) ^ 0x3c6ef372));
    let h = this.fine;
    for (let r = 0; r < 3; r++) h = h.map((x, i) => mix(Math.imul(x, 41) + chem.nbr[i].reduce((t, j) => (t + mix(h[j] ^ 0x1b873593)) | 0, 0)));
    this.wide = h;
  }

  keys(tile: Tile): TileKeys {
    const inside = new Set(tile.atoms);
    const outside = (x: number) => this.chem.nbr[x].reduce((t, y) => (inside.has(y) ? t : (t + this.coarseHash[y]) | 0), 0);
    return {
      wide: fragmentKey(this.chem, tile, (x) => this.wide[x]),
      env: fragmentKey(this.chem, tile, (x) => (Math.imul(this.fine[x], 17) + outside(x)) | 0),
      frag: fragmentKey(this.chem, tile, (x) => this.fine[x]),
      shape: this.shape(tile),
    };
  }

  private shape({ atoms, shared }: Tile): string {
    const c = this.chem;
    const inside = new Set(atoms);
    const size = atoms.length - shared.length / 2;
    const inRing = atoms.filter((x) => c.ring[x]).length;
    const state = inRing === 0 ? "chain" : inRing === atoms.length ? (atoms.every((x) => c.aromatic[x]) ? "arom" : "ring") : "mixed";
    // the free oxygens of a carboxylate are equal, whichever of them is drawn with the double bond
    const pi = (i: number) => (/[mp]$/.test(this.labels.fine[i]) ? 1 : c.pi[i]);
    let cutPi = 0;
    let cutEnd = 0;
    let cutPolar = 0;
    for (const x of atoms) {
      if (shared.includes(x)) continue;
      for (const y of c.nbr[x]) {
        if (inside.has(y)) continue;
        if (c.nbr[y].length === 1) cutEnd++;
        if (!c.aromatic[x] && !c.aromatic[y] && pi(x) && pi(y)) cutPi++;
        const polar = (i: number) => c.atoms[i].el !== "C";
        if ((polar(x) && pi(y) && !c.aromatic[y]) || (polar(y) && pi(x) && !c.aromatic[x])) cutPolar++;
      }
    }
    const hetero = atoms.filter((x) => c.atoms[x].el !== "C").length;
    return `${size}|${shared.length}|${state}|${Math.min(cutEnd, 2)}|${Math.min(cutPi, 1)}|${Math.min(cutPolar, 1)}|${Math.min(hetero, 2)}`;
  }
}

/** Atoms that published mappings share between two beads: ring atoms, an O between two P, a CH2 between two C=O. */
function shareable(c: Chem, x: number): boolean {
  if (c.nbr[x].length < 2) return false;
  if (c.ring[x]) return true;
  const el = c.atoms[x].el;
  if (el === "O") return c.nbr[x].every((y) => c.atoms[y].el === "P");
  return el === "C" && c.atoms[x].nH === 2 && c.nbr[x].every((y) => c.atoms[y].el === "C" && c.pi[y] === 1 && !c.ring[y]);
}

/** All tiles of a molecule. Shared atoms are ends of the tile that go on outside of it. */
export function allTiles(c: Chem, maxAtoms = MAX_ATOMS): Tile[] {
  const out: Tile[] = [];
  const n = c.atoms.length;
  const may = c.atoms.map((_, x) => shareable(c, x));
  const emit = (atoms: number[]) => {
    const sorted = [...atoms].sort((a, b) => a - b);
    out.push({ atoms: sorted, shared: [] });
    if (atoms.length < 2) return;
    const inside = new Set(sorted);
    const ends = sorted.filter((x) => may[x] && c.nbr[x].filter((y) => inside.has(y)).length === 1 && c.nbr[x].some((y) => !inside.has(y)));
    for (let i = 0; i < ends.length; i++) {
      out.push({ atoms: sorted, shared: [ends[i]] });
      if (atoms.length < 3) continue;
      for (let j = i + 1; j < ends.length; j++) out.push({ atoms: sorted, shared: [ends[i], ends[j]] });
    }
  };
  // each connected set once: grow from its smallest atom, never adding an atom that was passed over before
  const grow = (atoms: number[], front: number[], passed: Set<number>) => {
    emit(atoms);
    if (atoms.length === maxAtoms) return;
    const skipped = new Set(passed);
    for (let k = 0; k < front.length; k++) {
      const x = front[k];
      if (skipped.has(x)) continue;
      skipped.add(x);
      const next = front.slice(k + 1).filter((y) => !skipped.has(y));
      for (const y of c.nbr[x]) if (!skipped.has(y) && !atoms.includes(y) && !next.includes(y)) next.push(y);
      grow([...atoms, x], next, skipped);
    }
  };
  for (let s = 0; s < n; s++) grow([s], c.nbr[s].filter((y) => y > s), new Set(Array.from({ length: s + 1 }, (_, i) => i)));
  return out;
}

export const tileId = (t: Tile) => `${t.atoms.join(",")}/${t.shared.join(",")}`;
