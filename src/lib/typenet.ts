/**
 * A small graph neural network that names the type of a bead from its atoms and everything up to five bonds away.
 *
 * It is trained on the same published beads as the trees (scripts/train_types.py) with enriched chemical-physics
 * features (NET_ATOM_FEATURES, NET_BOND_KINDS, NET_EXTRA) and a multi-shell readout (bead sum, bead max, 1-bond shell,
 * 2-to-5-bond outer shell), plus an optional training-only hydration free energy head fitted on leak-free FreeSolv
 * molecules. `ATOM_FEATURES`, `BOND_KINDS`, `EXTRA`, and `beadGraph` remain unchanged for `typetrees.ts`.
 */
import type { Chem } from "./perceive";
import { atomLabels, type AtomLabels, type Tile } from "./tiles";
import { splitType } from "./typing";

/** Atoms further from the bead than this are not looked at. */
export const REACH = 5;

const ELEMENTS = ["C", "N", "O", "S", "P", "F", "Cl", "Br", "I", "Si", "B"];
const HALOGENS = ["F", "Cl", "Br", "I"];
const ATOM_MASS: Record<string, number> = {
  C: 12.011,
  N: 14.007,
  O: 15.999,
  S: 32.06,
  P: 30.974,
  F: 18.998,
  Cl: 35.45,
  Br: 79.904,
  I: 126.904,
  Si: 28.085,
  B: 10.81,
};

/** Base atom features used by `typetrees.ts` and `beadGraph()`. */
export const ATOM_FEATURES = [
  ...ELEMENTS,
  "other element",
  ...[0, 1, 2, 3, 4].map((n) => `${n} hydrogens`),
  "positive",
  "negative",
  "aromatic",
  ...[0, 1, 2].map((n) => `${n} double bonds`),
  ...[3, 4, 5, 6, 7, 8].map((n) => `in a ring of ${n}`),
  ...[0, 1, 2, 3, 4].map((n) => `${n} neighbours`),
  "in a ring",
  "halogen",
  "in the bead",
  "shared by the bead",
  ...[1, 2, 3, 4, 5].map((n) => `${n} bonds away`),
] as const;
const AT = new Map<string, number>(ATOM_FEATURES.map((name, i) => [name, i]));

export const BOND_KINDS = ["single", "double", "triple", "aromatic", "in a ring"] as const;
export const EXTRA = ["heavy atoms / 4", "positive", "negative", "more than one charge"] as const;

/** Enriched physics atom features used by `TypeNet` and `netGraph()`. */
export const NET_ATOM_FEATURES = [
  ...ATOM_FEATURES,
  "hbond donor",
  "hbond acceptor",
  "carbonyl carbon",
  "carbonyl oxygen",
  "hydroxyl",
  "ether or ester O",
  "amine or amide N",
  "conjugated to hetero",
  "terminal atom",
  "quaternary or bridgehead",
  "in fused ring",
] as const;
const NAT = new Map<string, number>(NET_ATOM_FEATURES.map((name, i) => [name, i]));
const SHELL1_INDEX = NET_ATOM_FEATURES.indexOf("1 bonds away");

/** Enriched bond kinds used by `TypeNet` and `netGraph()`. */
export const NET_BOND_KINDS = [...BOND_KINDS, "inside bead", "crosses boundary"] as const;

/** Enriched bead-level summary numbers used by `TypeNet` and `netGraph()`. */
export const NET_EXTRA = [
  ...EXTRA,
  "effective mass / 56",
  "hydrogens / 8",
  "shared atoms / 2",
  "ring fraction",
  "aromatic fraction",
  "fused ring fraction",
  "heteroatom fraction",
  "hbond donors / 2",
  "hbond acceptors / 2",
  "cut bonds / 4",
  "small ring flag",
  "six ring flag",
] as const;

/** A bead as the network or trees see it. */
export interface BeadGraph {
  /** for every atom the features that are true, as indices; the atoms of the bead come first */
  atoms: number[][];
  /** weight of the atom in the bead: 1, 1/2 when it is shared, 0 outside */
  weight: number[];
  /** bonded atoms and the kinds of the bond */
  bonds: [number, number, number[]][];
  extra: number[];
}

function isHbondDonor(chem: Chem, a: number): boolean {
  const { el, nH } = chem.atoms[a];
  return (el === "O" || el === "N" || el === "S") && nH > 0;
}

function isHbondAcceptor(chem: Chem, a: number): boolean {
  const { el, nH } = chem.atoms[a];
  if (el !== "O" && el !== "N" && el !== "F") return false;
  if (el === "N" && chem.q[a] > 0 && nH === 0) return false;
  if (el === "N" && chem.aromatic[a] && nH > 0) return false;
  return true;
}

export function beadGraph(chem: Chem, tile: Tile, charge: number, labels: AtomLabels = atomLabels(chem)): BeadGraph {
  const far = new Array<number>(chem.atoms.length).fill(Infinity);
  const queue = [...tile.atoms];
  for (const a of queue) far[a] = 0;
  for (let k = 0; k < queue.length; k++)
    if (far[queue[k]] < REACH)
      for (const b of chem.nbr[queue[k]])
        if (far[b] === Infinity) {
          far[b] = far[queue[k]] + 1;
          queue.push(b);
        }
  const at = new Map(queue.map((a, i) => [a, i]));
  const sameRing = (i: number, j: number) => chem.rings.some((r) => r.includes(i) && r.includes(j));
  const feature = (name: string) => {
    const i = AT.get(name);
    if (i === undefined) throw new Error(`the network has no input for "${name}"`);
    return i;
  };
  const atoms = queue.map((a) => {
    const { el, nH } = chem.atoms[a];
    const spread = labels.fine[a].slice(-1); // "p" and "m" stand for a charge that several like atoms share
    const list = [ELEMENTS.includes(el) ? el : "other element", `${Math.min(nH, 4)} hydrogens`, `${Math.min(chem.pi[a], 2)} double bonds`, `${Math.min(chem.nbr[a].length, 4)} neighbours`];
    if (chem.q[a] > 0 || spread === "p") list.push("positive");
    if (chem.q[a] < 0 || spread === "m") list.push("negative");
    if (chem.aromatic[a]) list.push("aromatic");
    if (chem.ring[a]) list.push("in a ring");
    if (HALOGENS.includes(el)) list.push("halogen");
    for (const size of new Set(chem.rings.filter((r) => r.includes(a)).map((r) => Math.min(Math.max(r.length, 3), 8)))) list.push(`in a ring of ${size}`);
    list.push(far[a] ? `${far[a]} bonds away` : tile.shared.includes(a) ? "shared by the bead" : "in the bead");
    return list.map(feature).sort((x, y) => x - y);
  });
  const bonds = chem.bonds.flatMap(([i, j], k): BeadGraph["bonds"] => {
    const [a, b] = [at.get(i), at.get(j)];
    if (a === undefined || b === undefined) return [];
    const ring = sameRing(i, j);
    const kind = ring && chem.aromatic[i] && chem.aromatic[j] ? 3 : Math.min(3, Math.max(1, chem.order[k])) - 1;
    return [[a, b, ring ? [kind, 4] : [kind]]];
  });
  return {
    atoms,
    weight: queue.map((a) => (far[a] ? 0 : tile.shared.includes(a) ? 0.5 : 1)),
    bonds,
    extra: [(tile.atoms.length - tile.shared.length / 2) / 4, Number(charge > 0), Number(charge < 0), Number(Math.abs(charge) > 1)],
  };
}

/** Physics-enriched graph representation for `TypeNet`. */
export function netGraph(chem: Chem, tile: Tile, charge: number, labels: AtomLabels = atomLabels(chem)): BeadGraph {
  const far = new Array<number>(chem.atoms.length).fill(Infinity);
  const queue = [...tile.atoms];
  for (const a of queue) far[a] = 0;
  for (let k = 0; k < queue.length; k++)
    if (far[queue[k]] < REACH)
      for (const b of chem.nbr[queue[k]])
        if (far[b] === Infinity) {
          far[b] = far[queue[k]] + 1;
          queue.push(b);
        }
  const at = new Map(queue.map((a, i) => [a, i]));
  const inTile = new Set(tile.atoms);
  const sameRing = (i: number, j: number) => chem.rings.some((r) => r.includes(i) && r.includes(j));
  const ringCount = (a: number) => chem.rings.filter((r) => r.includes(a)).length;
  const feature = (name: string) => {
    const i = NAT.get(name);
    if (i === undefined) throw new Error(`the network has no input for "${name}"`);
    return i;
  };
  const atoms = queue.map((a) => {
    const { el, nH } = chem.atoms[a];
    const spread = labels.fine[a].slice(-1);
    const list = [ELEMENTS.includes(el) ? el : "other element", `${Math.min(nH, 4)} hydrogens`, `${Math.min(chem.pi[a], 2)} double bonds`, `${Math.min(chem.nbr[a].length, 4)} neighbours`];
    if (chem.q[a] > 0 || spread === "p") list.push("positive");
    if (chem.q[a] < 0 || spread === "m") list.push("negative");
    if (chem.aromatic[a]) list.push("aromatic");
    if (chem.ring[a]) list.push("in a ring");
    if (HALOGENS.includes(el)) list.push("halogen");
    for (const size of new Set(chem.rings.filter((r) => r.includes(a)).map((r) => Math.min(Math.max(r.length, 3), 8)))) list.push(`in a ring of ${size}`);
    list.push(far[a] ? `${far[a]} bonds away` : tile.shared.includes(a) ? "shared by the bead" : "in the bead");

    if (isHbondDonor(chem, a)) list.push("hbond donor");
    if (isHbondAcceptor(chem, a)) list.push("hbond acceptor");
    if (el === "C" && chem.pi[a] >= 1 && chem.nbr[a].some((b) => chem.atoms[b].el === "O" && chem.nbr[b].length === 1 && chem.pi[b] >= 1)) list.push("carbonyl carbon");
    if (el === "O" && chem.nbr[a].length === 1 && chem.pi[a] >= 1) list.push("carbonyl oxygen");
    if (el === "O" && nH === 1 && chem.nbr[a].length === 1) list.push("hydroxyl");
    if (el === "O" && nH === 0 && chem.nbr[a].length === 2) list.push("ether or ester O");
    if (el === "N" && !chem.aromatic[a] && chem.pi[a] === 0) list.push("amine or amide N");
    if ((chem.pi[a] > 0 || chem.aromatic[a]) && chem.nbr[a].some((b) => chem.atoms[b].el !== "C")) list.push("conjugated to hetero");
    if (chem.nbr[a].length === 1) list.push("terminal atom");
    if (chem.nbr[a].length >= 3 && nH === 0) list.push("quaternary or bridgehead");
    if (ringCount(a) >= 2) list.push("in fused ring");

    return list.map(feature).sort((x, y) => x - y);
  });
  const bonds = chem.bonds.flatMap(([i, j], k): BeadGraph["bonds"] => {
    const [a, b] = [at.get(i), at.get(j)];
    if (a === undefined || b === undefined) return [];
    const ring = sameRing(i, j);
    const kind = ring && chem.aromatic[i] && chem.aromatic[j] ? 3 : Math.min(3, Math.max(1, chem.order[k])) - 1;
    const kinds = [kind];
    if (ring) kinds.push(4);
    const fi = far[i] === 0;
    const fj = far[j] === 0;
    if (fi && fj) kinds.push(5);
    else if (fi !== fj) kinds.push(6);
    return [[a, b, kinds]];
  });

  const heavyEff = tile.atoms.length - tile.shared.length / 2;
  let effMass = 0;
  let hSum = 0;
  let ringSum = 0;
  let aromSum = 0;
  let fusedSum = 0;
  let heteroSum = 0;
  let donors = 0;
  let acceptors = 0;
  let cutBonds = 0;
  let smallRing = 0;
  let sixRing = 0;
  for (const a of tile.atoms) {
    const shared = tile.shared.includes(a);
    const w = shared ? 0.5 : 1;
    const { el, nH } = chem.atoms[a];
    effMass += w * (ATOM_MASS[el] ?? 12.011);
    if (!shared) {
      effMass += nH * 1.008;
      hSum += nH;
      for (const b of chem.nbr[a]) if (!inTile.has(b)) cutBonds += 1;
    }
    if (chem.ring[a]) ringSum += w;
    if (chem.aromatic[a]) aromSum += w;
    if (ringCount(a) >= 2) fusedSum += w;
    if (el !== "C") heteroSum += w;
    if (isHbondDonor(chem, a)) donors += w;
    if (isHbondAcceptor(chem, a)) acceptors += w;
    for (const r of chem.rings) {
      if (!r.includes(a)) continue;
      if (r.length <= 5) smallRing = 1;
      if (r.length === 6) sixRing = 1;
    }
  }
  const denom = Math.max(0.5, heavyEff);

  return {
    atoms,
    weight: queue.map((a) => (far[a] ? 0 : tile.shared.includes(a) ? 0.5 : 1)),
    bonds,
    extra: [
      heavyEff / 4,
      Number(charge > 0),
      Number(charge < 0),
      Number(Math.abs(charge) > 1),
      effMass / 56,
      hSum / 8,
      tile.shared.length / 2,
      ringSum / denom,
      aromSum / denom,
      fusedSum / denom,
      heteroSum / denom,
      donors / 2,
      acceptors / 2,
      cutBonds / 4,
      smallRing,
      sixRing,
    ],
  };
}

/** A weight matrix (rows x columns, row by row), or a row of offsets. */
interface Matrix {
  rows: number;
  columns: number;
  data: Float64Array;
}

/** The file of the training script: every matrix as bytes from -127 to 127 (base64) with one factor for each column. */
export interface TypeNetFile {
  atomFeatures: string[];
  hidden: number;
  layers: number;
  /** the types it can name */
  types: string[];
  /** the sizes, family-and-level pairs and labels the types are put together from */
  parts: [string[], string[], string[]];
  networks: Record<string, { shape: [number, number]; scale: number[]; bytes: string }>[];
  trained: { beads: number; molecules: number };
}

export interface TypeNet {
  types: string[];
  hidden: number;
  layers: number;
  /** for every type the number of its size, its family with the level, and its labels */
  partOf: [number, number, number][];
  charged: boolean[];
  networks: Map<string, Matrix>[];
}

export function readTypeNet(file: TypeNetFile): TypeNet {
  if (file.atomFeatures.join() !== NET_ATOM_FEATURES.join()) throw new Error("the network was trained on other atom features than this program has: run scripts/train_types.py again");
  return {
    types: file.types,
    hidden: file.hidden,
    layers: file.layers,
    partOf: file.types.map((type) => {
      const { size, family, level, labels } = splitType(type);
      const place = [file.parts[0].indexOf(size), file.parts[1].indexOf(`${family}${level || ""}`), file.parts[2].indexOf(labels)] as [number, number, number];
      if (place.includes(-1)) throw new Error(`the network has no parts for the type ${type}`);
      return place;
    }),
    charged: file.types.map((type) => ["Q", "D"].includes(splitType(type).family)),
    networks: file.networks.map(
      (matrices) =>
        new Map(
          Object.entries(matrices).map(([name, { shape, scale, bytes }]) => {
            const [rows, columns] = shape;
            const text = atob(bytes);
            if (text.length !== rows * columns || scale.length !== columns) throw new Error(`the weights "${name}" are ${text.length} numbers with ${scale.length} factors, not ${rows} x ${columns}`);
            const data = Float64Array.from({ length: rows * columns }, (_, i) => (((text.charCodeAt(i) + 128) & 255) - 128) * scale[i % columns]);
            return [name, { rows, columns, data }];
          }),
        ),
    ),
  };
}

/** out += factor * row times matrix */
function multiply(row: Float64Array, m: Matrix, out: Float64Array): void {
  for (let i = 0; i < m.rows; i++) {
    const x = row[i];
    if (!x) continue;
    for (let j = 0, k = i * m.columns; j < m.columns; j++, k++) out[j] += x * m.data[k];
  }
}

/** Probability of every type (in the order of `net.types`): the mean over the networks. Only Q and D beads carry a charge. */
export function netTypes(net: TypeNet, graph: BeadGraph): Float64Array {
  const n = graph.atoms.length;
  const size = net.hidden;
  const charged = graph.extra[1] + graph.extra[2] > 0;
  const mean = new Float64Array(net.types.length);
  for (const network of net.networks) {
    const get = (name: string) => {
      const m = network.get(name);
      if (!m) throw new Error(`the network has no weights "${name}"`);
      return m;
    };
    const layer = (name: string, input: Float64Array) => {
      const out = Float64Array.from(get(`${name}_b`).data);
      multiply(input, get(`${name}_w`), out);
      return out;
    };
    const relu = (v: Float64Array) => {
      for (let i = 0; i < v.length; i++) if (v[i] < 0) v[i] = 0;
      return v;
    };
    const first = get("in_w");
    let h = graph.atoms.map((features) => {
      const out = Float64Array.from(get("in_b").data);
      for (const f of features) for (let j = 0; j < size; j++) out[j] += first.data[f * size + j];
      return relu(out);
    });
    for (let l = 0; l < net.layers; l++) {
      const message = h.map((row) => Float64Array.from(row));
      for (let kind = 0; kind < NET_BOND_KINDS.length; kind++) {
        const weights = get(`m${l}${kind}`);
        const sent = new Map<number, Float64Array>();
        const from = (i: number) => {
          let out = sent.get(i);
          if (!out) {
            out = new Float64Array(size);
            multiply(h[i], weights, out);
            sent.set(i, out);
          }
          return out;
        };
        for (const [i, j, kinds] of graph.bonds) {
          if (!kinds.includes(kind)) continue;
          const [a, b] = [from(i), from(j)];
          for (let c = 0; c < size; c++) {
            message[i][c] += b[c];
            message[j][c] += a[c];
          }
        }
      }
      h = h.map((row, i) => {
        const change = layer(`v${l}`, relu(layer(`u${l}`, message[i])));
        let square = 0;
        for (let c = 0; c < size; c++) {
          change[c] += row[c];
          square += change[c] * change[c];
        }
        const length = Math.sqrt(square / size + 1);
        for (let c = 0; c < size; c++) change[c] /= length;
        return change;
      });
    }
    // Multi-shell readout: bead sum (/3), bead max, 1-bond shell (/4), 2-to-5-bond outer shell (/8), and extra numbers
    const read = new Float64Array(4 * size + NET_EXTRA.length);
    for (let c = 0; c < size; c++) {
      let most = -Infinity;
      for (let i = 0; i < n; i++) {
        const w = graph.weight[i];
        if (w) {
          read[c] += (w * h[i][c]) / 3;
          most = Math.max(most, h[i][c]);
        } else if (graph.atoms[i].includes(SHELL1_INDEX)) {
          read[2 * size + c] += h[i][c] / 4;
        } else {
          read[3 * size + c] += h[i][c] / 8;
        }
      }
      read[size + c] = most;
    }
    graph.extra.forEach((x, i) => (read[4 * size + i] = x));
    const bead = relu(layer("r1", read));
    const [bySize, byLevel, byLabel, whole] = ["o0", "o1", "o2", "full"].map((name) => layer(name, bead));
    let top = -Infinity;
    const score = net.types.map((_, t) => {
      if (net.charged[t] !== charged) return -Infinity;
      const [s, f, l] = net.partOf[t];
      const x = bySize[s] + byLevel[f] + byLabel[l] + whole[t];
      top = Math.max(top, x);
      return x;
    });
    const total = score.reduce((sum, x) => sum + Math.exp(x - top), 0);
    score.forEach((x, t) => (mean[t] += Math.exp(x - top) / total / net.networks.length));
  }
  return mean;
}
