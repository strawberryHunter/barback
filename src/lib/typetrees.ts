/**
 * Randomized decision trees that name the type of a bead from counts of its atoms and of those up to three bonds away.
 *
 * They learn from the same published beads as the network (typenet.ts) and see the same graph of a bead, but only as
 * counts. Alone they are about as often right as the network; they err on other beads, so the mean of the two is right
 * more often than either, most of all when nothing like the molecule was in the training data (validation/benchmark-similar.json).
 * scripts/train_trees.py trains them and describes the file; this is the arithmetic to run it.
 */
import { ATOM_FEATURES, type BeadGraph } from "./typenet";
import { splitType } from "./typing";

export interface TypeTreesFile {
  atomFeatures: string[];
  /** how many bonds away the atoms of each shell are */
  shells: number[];
  /** the counts the trees look at, as places in the row of `beadCounts` */
  columns: number[];
  types: string[];
  /** the leaves of several types: number of the type and its part */
  mixed: [number, number][][];
  /** two bytes a node (base64), a node before its left branch before its right one */
  trees: string[];
  trained: { beads: number; molecules: number };
}

interface Tree {
  column: Uint8Array;
  value: Uint8Array;
  /** where the right branch starts; the left one starts at the next node */
  right: Int32Array;
}

export interface TypeTrees {
  types: string[];
  shells: number[];
  columns: number[];
  charged: boolean[];
  mixed: [number, number][][];
  trees: Tree[];
}

const PURE = 254;
const MIXED = 255;
/** The counts are multiples of 1/8 and are compared as whole numbers of eighths. */
const STEP = 8;

function readTree(text: string, file: TypeTreesFile): Tree {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const n = bytes.length / 2;
  const column = new Uint8Array(Math.ceil(n));
  const value = new Uint8Array(Math.ceil(n));
  const right = new Int32Array(Math.ceil(n)).fill(-1);
  // the splits whose right branch has not begun yet
  const open: number[] = [];
  let more = Number.isInteger(n) && n > 0;
  let k = 0;
  for (; more && k < n; k++) {
    column[k] = bytes[2 * k];
    value[k] = bytes[2 * k + 1];
    if (column[k] < PURE) {
      if (column[k] >= file.columns.length) break;
      open.push(k);
      continue;
    }
    if (column[k] === PURE && value[k] >= file.types.length) break;
    if (column[k] === MIXED && value[k] === 255) continue; // the row goes on in the next node
    const split = open.pop();
    if (split === undefined) more = false;
    else right[split] = k + 1;
  }
  if (more || !k || k !== n) throw new Error(`a tree of bead types is damaged: it does not end where its ${bytes.length} bytes do`);
  return { column, value, right };
}

export function readTypeTrees(file: TypeTreesFile): TypeTrees {
  if (file.atomFeatures.join() !== ATOM_FEATURES.join()) throw new Error("the trees were trained on other atom features than this program has: run scripts/train_trees.py again");
  return {
    types: file.types,
    shells: file.shells,
    columns: file.columns,
    charged: file.types.map((type) => ["Q", "D"].includes(splitType(type).family)),
    mixed: file.mixed,
    trees: file.trees.map((t) => readTree(t, file)),
  };
}

/** The row of counts of a bead, as `counts` of scripts/train_trees.py makes it. */
export function beadCounts(graph: BeadGraph, shells: readonly number[]): Float64Array {
  const n = ATOM_FEATURES.length;
  const out = new Float64Array((2 + shells.length) * n + graph.extra.length);
  const far = shells.map((k) => (ATOM_FEATURES as readonly string[]).indexOf(`${k} bonds away`));
  graph.atoms.forEach((active, i) => {
    const weight = graph.weight[i];
    if (weight > 0) {
      for (const f of active) {
        out[f] += weight;
        out[n + f] += 1;
      }
      return;
    }
    far.forEach((feature, k) => {
      if (active.includes(feature)) for (const f of active) out[(2 + k) * n + f] += 1;
    });
  });
  out.set(graph.extra, (2 + shells.length) * n);
  return out;
}

/** Probability of every type (in the order of `trees.types`): the mean over the trees. Only Q and D beads carry a charge. */
export function treeTypes(trees: TypeTrees, graph: BeadGraph): Float64Array {
  const row = beadCounts(graph, trees.shells);
  const steps = trees.columns.map((c) => row[c] * STEP);
  const out = new Float64Array(trees.types.length);
  for (const { column, value, right } of trees.trees) {
    let k = 0;
    while (column[k] < PURE) k = steps[column[k]] <= value[k] ? k + 1 : right[k];
    if (column[k] === PURE) {
      out[value[k]] += 1;
      continue;
    }
    let place = 0;
    for (; value[k] === 255; k++) place += 255;
    for (const [type, part] of trees.mixed[place + value[k]]) out[type] += part;
  }
  const charged = graph.extra[1] + graph.extra[2] > 0;
  let total = 0;
  trees.charged.forEach((c, i) => {
    if (c !== charged) out[i] = 0;
    total += out[i];
  });
  // no tree knows a type with this charge: nothing to say, every type 0
  return total ? out.map((x) => x / total) : out;
}
