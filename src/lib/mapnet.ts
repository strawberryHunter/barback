/**
 * A small graph neural network that scores the tiles of a molecule: how good a bead each connected group of atoms is.
 *
 * Messages between bonded atoms tell every atom what is around it. A tile is then scored from its atoms, the ones it
 * shares, the atoms next to it, and the features of mapping.ts (how often the published models use the fragment, its
 * size, the bonds it cuts). The scores add up over a cover and mapping.ts compares all covers, so the network is
 * trained on whole mappings: it makes the published one as probable as possible among all the molecule allows
 * (scripts/train_mapnet.py). This file holds what the network sees and the arithmetic to run it; the training script
 * reads the same inputs from scripts/export_mappings.ts.
 */
import { FEATURES, type Problem } from "./mapping";
import type { Chem } from "./perceive";
import { atomLabels, type Tile } from "./tiles";

const ELEMENTS = ["C", "N", "O", "S", "P", "F", "Cl", "Br", "I"];

/** What can be true of an atom, in the order of the input weights. */
export const ATOM_INPUTS = [
  ...ELEMENTS,
  "other element",
  ...[0, 1, 2, 3].map((n) => `${n} hydrogens`),
  ...[1, 2, 3, 4].map((n) => `${n} neighbours`),
  "positive",
  "negative",
  "shares a negative charge",
  "shares a positive charge",
  ...[0, 1, 2].map((n) => `${n} double bonds`),
  "aromatic",
  "in no ring",
  "in a ring of 3 or 4",
  "in a ring of 5",
  "in a ring of 6",
  "in a ring of 7 or more",
] as const;
const AT = new Map<string, number>(ATOM_INPUTS.map((name, i) => [name, i]));

/** What can be true of a bond. */
export const BOND_INPUTS = ["aromatic", "between two atoms with double bonds", "between two ring atoms"] as const;

/** A molecule as the network sees it: the inputs that are true for every atom and bond, as numbers in the lists above. */
export interface MoleculeGraph {
  atoms: number[][];
  bonds: [number, number, number[]][];
}

export function moleculeGraph(chem: Chem): MoleculeGraph {
  const { fine } = atomLabels(chem);
  // the oxygens of a carboxylate are equal: which of them has the charge and which the double bond is only how it is drawn
  const shares = (i: number) => /[mp]$/.test(fine[i]);
  const double = (i: number) => shares(i) || chem.pi[i] > 0;
  const atoms = chem.atoms.map(({ el, nH }, i) => {
    const ring = chem.ring[i];
    const list = [ELEMENTS.includes(el) ? el : "other element", `${nH} hydrogens`, `${chem.nbr[i].length} neighbours`];
    if (shares(i)) list.push(fine[i].endsWith("m") ? "shares a negative charge" : "shares a positive charge");
    else {
      list.push(`${chem.pi[i]} double bonds`);
      if (chem.q[i]) list.push(chem.q[i] > 0 ? "positive" : "negative");
    }
    if (chem.aromatic[i]) list.push("aromatic");
    list.push(!ring ? "in no ring" : ring < 5 ? "in a ring of 3 or 4" : ring > 6 ? "in a ring of 7 or more" : `in a ring of ${ring}`);
    // a count beyond the published molecules (methane, a metal with six neighbours) has no input of its own
    return list.flatMap((name) => AT.get(name) ?? []).sort((a, b) => a - b);
  });
  const bonds = chem.bonds.map(([i, j]): MoleculeGraph["bonds"][number] => {
    const aromatic = chem.aromatic[i] && chem.aromatic[j];
    const kinds: number[] = [];
    if (aromatic) kinds.push(0);
    else if (double(i) && double(j)) kinds.push(1);
    if (chem.ring[i] && chem.ring[j]) kinds.push(2);
    return [i, j, kinds];
  });
  return { atoms, bonds };
}

/** The atoms next to a tile, once for every bond from an atom that is the tile's alone. */
export function aroundTile(chem: Chem, { atoms, shared }: Tile): number[] {
  return atoms.flatMap((a) => (shared.includes(a) ? [] : chem.nbr[a].filter((b) => !atoms.includes(b))));
}

/** A weight matrix (rows x columns, row by row), or a row of offsets. */
interface Matrix {
  rows: number;
  columns: number;
  data: Float64Array;
}

/** The file of the training script: every matrix as bytes from -127 to 127 (base64) with one factor for each column, as in typenet.ts. */
export interface MapNetFile {
  atomInputs: string[];
  bondInputs: string[];
  tileInputs: string[];
  hidden: number;
  layers: number;
  networks: Record<string, { shape: [number, number]; scale: number[]; bytes: string }>[];
  /** the published molecules it learned from, and the made-up molecules whose parent beads it was told to keep */
  trained: { molecules: number; made?: number };
}

export interface MapNet {
  hidden: number;
  layers: number;
  networks: Map<string, Matrix>[];
}

function readMatrix(name: string, { shape: [rows, columns], scale, bytes }: MapNetFile["networks"][number][string]): Matrix {
  const text = atob(bytes);
  if (text.length !== rows * columns || scale.length !== columns) throw new Error(`the weights "${name}" are ${text.length} numbers with ${scale.length} factors, not ${rows} x ${columns}`);
  return { rows, columns, data: Float64Array.from({ length: rows * columns }, (_, i) => (((text.charCodeAt(i) + 128) & 255) - 128) * scale[i % columns]) };
}

export function readMapNet(file: MapNetFile): MapNet {
  const same = (a: readonly string[], b: readonly string[]) => a.join("|") === b.join("|");
  if (!same(file.atomInputs, ATOM_INPUTS) || !same(file.bondInputs, BOND_INPUTS) || !same(file.tileInputs, FEATURES))
    throw new Error("the mapping network was trained on other inputs than this program has: run scripts/train_mapnet.py again");
  return { hidden: file.hidden, layers: file.layers, networks: file.networks.map((matrices) => new Map(Object.entries(matrices).map(([name, m]) => [name, readMatrix(name, m)]))) };
}

const silu = (x: number) => x / (1 + Math.exp(-x));

/** The log odds (features 1 to 4) are divided by this, so that all inputs are about as large. */
const LOG_ODDS = 3;

/** A score for every tile of the problem, the mean over the networks. */
export function tileScores(net: MapNet, { chem, tiles, rows }: Pick<Problem, "chem" | "tiles" | "rows">): Float64Array {
  const graph = moleculeGraph(chem);
  const size = net.hidden;
  const around = tiles.map((t) => aroundTile(chem, t));
  const inputs = rows.map((row) => row.map(([k, v]): [number, number] => [k, k >= 1 && k <= 4 ? v / LOG_ODDS : v]));
  const mean = new Float64Array(tiles.length);
  for (const network of net.networks) {
    const get = (name: string) => {
      const m = network.get(name);
      if (!m) throw new Error(`the mapping network has no weights "${name}"`);
      return m;
    };
    /** out += x times row i of the matrix */
    const add = (out: Float64Array, m: Matrix, i: number, x: number) => {
      for (let j = 0, k = i * m.columns; j < m.columns; j++, k++) out[j] += x * m.data[k];
    };
    const input = [get("in_w"), get("in_b")];
    let h = graph.atoms.map((list) => {
      const out = Float64Array.from(input[1].data);
      for (const i of list) add(out, input[0], i, 1);
      return out.map(silu);
    });
    for (let l = 0; l < net.layers; l++) {
      const [mw, mb, uw, ub, nw, nb] = [`m${l}_w`, `m${l}_b`, `u${l}_w`, `u${l}_b`, `n${l}_w`, `n${l}_b`].map(get);
      const sum = h.map(() => new Float64Array(size));
      const send = (from: number, to: number, kinds: number[]) => {
        const out = Float64Array.from(mb.data);
        for (let c = 0; c < size; c++) {
          add(out, mw, c, h[from][c]);
          add(out, mw, size + c, h[to][c]);
        }
        for (const k of kinds) add(out, mw, 2 * size + k, 1);
        for (let c = 0; c < size; c++) sum[to][c] += silu(out[c]);
      };
      for (const [i, j, kinds] of graph.bonds) {
        send(i, j, kinds);
        send(j, i, kinds);
      }
      h = h.map((old, i) => {
        const out = Float64Array.from(ub.data);
        for (let c = 0; c < size; c++) {
          add(out, uw, c, old[c]);
          add(out, uw, size + c, sum[i][c]);
        }
        for (let c = 0; c < size; c++) out[c] = old[c] + silu(out[c]);
        const middle = out.reduce((t, x) => t + x, 0) / size;
        const spread = Math.sqrt(out.reduce((t, x) => t + (x - middle) ** 2, 0) / size + 1e-5);
        return out.map((x, c) => ((x - middle) / spread) * nw.data[c] + nb.data[c]);
      });
    }
    const [r, rb, o, ob, lin] = ["r_w", "r_b", "o_w", "o_b", "lin"].map(get);
    // what an atom gives to a tile that owns it, shares it, or lies next to it
    const gives = [0, 1, 2].map((part) => h.map((row) => {
      const out = new Float64Array(r.columns);
      for (let c = 0; c < size; c++) add(out, r, part * size + c, row[c] / 2);
      return out;
    }));
    tiles.forEach((t, i) => {
      const out = Float64Array.from(rb.data);
      const take = (part: number, a: number) => {
        const g = gives[part][a];
        for (let c = 0; c < out.length; c++) out[c] += g[c];
      };
      for (const a of t.atoms) take(t.shared.includes(a) ? 1 : 0, a);
      for (const a of around[i]) take(2, a);
      let score = ob.data[0];
      for (const [k, v] of inputs[i]) {
        add(out, r, 3 * size + k, v);
        score += v * lin.data[k];
      }
      for (let c = 0; c < out.length; c++) score += silu(out[c]) * o.data[c];
      mean[i] += score / net.networks.length;
    });
  }
  return mean;
}
