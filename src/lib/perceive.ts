/**
 * Chemistry of a molecule from elements, hydrogen counts and connectivity: double bonds, formal charges, rings,
 * aromaticity. Bond orders of the input are not used, so all file formats give the same answer.
 */
import { findRings, neighbours, type Bond } from "./graph";

export interface HeavyGraph {
  /** element symbol and number of bonded hydrogens of each heavy atom */
  atoms: { el: string; nH: number }[];
  bonds: Bond[];
}

export interface Chem extends HeavyGraph {
  nbr: number[][];
  /** number of double-bond equivalents at the atom: 1 in C=C, 2 in C#N */
  pi: number[];
  /** formal charge (e) */
  q: number[];
  /** order of each bond (1, 2, 3) in one Kekule structure, same order as `bonds` */
  order: number[];
  /** rings of up to 8 atoms, in ring order */
  rings: number[][];
  /** size of the smallest ring of the atom, 0 when it is in none */
  ring: number[];
  aromatic: boolean[];
  /** atoms whose valence could not be satisfied, usually because hydrogens are missing */
  open: number[];
}

const METALS = new Set(["Li", "Na", "K", "Rb", "Cs", "Mg", "Ca", "Sr", "Ba", "Zn", "Fe", "Cu", "Mn", "Co", "Ni", "Al", "Ag", "Cd", "Hg", "Pt", "Pd", "Au"]);

/** Search limit for one alternating path; far above what drug-like molecules need. */
const PATH_STEPS = 200000;

export function perceive(g: HeavyGraph): Chem {
  const n = g.atoms.length;
  const nbr = neighbours(n, g.bonds);
  const el = g.atoms.map((a) => a.el);
  const sigma = g.atoms.map((a, i) => a.nH + nbr[i].length);
  const terminal = (i: number) => sigma[i] === 1 && (el[i] === "O" || el[i] === "S" || el[i] === "Se" || el[i] === "N");
  const iminoN = (i: number) => el[i] === "N" && sigma[i] === 2;

  // How many double bonds an atom makes when neutral (cap), and one more when it takes a positive charge (extra).
  const cap = new Array<number>(n).fill(0);
  const extra = new Array<number>(n).fill(0);
  const hyper = new Array<boolean>(n).fill(false); // S and P above their low valence: double bonds to end atoms only
  for (let i = 0; i < n; i++) {
    const s = sigma[i];
    const ends = nbr[i].filter((j) => terminal(j) || iminoN(j)).length;
    switch (el[i]) {
      case "C":
      case "Si":
        cap[i] = Math.max(0, 4 - s);
        break;
      case "N":
        if (s === 3 && nbr[i].filter((j) => el[j] === "O" && sigma[j] === 1).length >= 2) cap[i] = 1; // nitro, nitrate
        else {
          cap[i] = Math.max(0, 3 - s);
          extra[i] = s <= 3 ? 1 : 0;
        }
        break;
      case "O":
        cap[i] = Math.max(0, 2 - s);
        break;
      case "S":
      case "Se":
        if (s <= 2) cap[i] = 2 - s;
        else {
          hyper[i] = true;
          cap[i] = Math.min(ends, s === 3 ? 1 : Math.max(0, 6 - s));
        }
        break;
      case "P":
        if (s <= 3) cap[i] = 3 - s;
        else {
          hyper[i] = true;
          cap[i] = Math.min(ends, Math.max(0, 5 - s));
        }
        break;
      case "Cl":
      case "Br":
      case "I":
        if (s > 1) {
          hyper[i] = true;
          cap[i] = Math.min(ends, 7 - s);
        }
        break;
    }
  }

  // Double bonds = a matching of the free valences. Atoms are served in the order C, S/P, N, O, so that a valence that
  // cannot be used ends up on the atom that carries a negative charge most easily.
  const slot: number[] = []; // slot -> atom
  const slotsOf: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < cap[i] + extra[i]; k++) {
      slotsOf[i].push(slot.length);
      slot.push(i);
    }
  const isExtra = (s: number) => slotsOf[slot[s]].indexOf(s) >= cap[slot[s]];
  const canPair = (i: number, j: number) => !(hyper[i] && !(terminal(j) || iminoN(j))) && !(hyper[j] && !(terminal(i) || iminoN(i)));
  const partner = new Array<number>(slot.length).fill(-1);
  const pairs = (i: number, j: number) => slotsOf[i].filter((s) => partner[s] >= 0 && slot[partner[s]] === j).length;
  const kept = new Set<number>();
  const rank = (i: number) => (el[i] === "C" || el[i] === "Si" ? 0 : hyper[i] || el[i] === "P" ? 1 : el[i] === "N" ? 2 : 3);

  const serve = (start: number, allowExtra: boolean): boolean => {
    let steps = 0;
    const onPath = new Set<number>([start]);
    // alternating path: free slot s takes slot t; t's old partner has to find another one, or stays free if it may
    const extend = (s: number): boolean => {
      // the positive charge of a guanidinium goes to the nitrogen with most hydrogens, as it is usually drawn
      const order = allowExtra ? [...nbr[slot[s]]].sort((a, b) => g.atoms[b].nH - g.atoms[a].nH) : nbr[slot[s]];
      for (const j of order) {
        if (!canPair(slot[s], j) || pairs(slot[s], j) >= 2) continue; // a triple bond at most
        for (const t of slotsOf[j]) {
          if (onPath.has(t) || partner[t] === s || (isExtra(t) && partner[t] < 0 && !allowExtra)) continue;
          if (++steps > PATH_STEPS) throw new Error("the double bonds could not be placed: search limit reached");
          const old = partner[t];
          onPath.add(t);
          let ok = old < 0;
          if (!ok) {
            onPath.add(old);
            partner[old] = -1;
            ok = !kept.has(old) || extend(old);
            if (!ok) {
              partner[old] = t;
              onPath.delete(old);
            }
          }
          if (ok) {
            partner[s] = t;
            partner[t] = s;
            return true;
          }
          onPath.delete(t);
        }
      }
      return false;
    };
    return extend(start);
  };

  const wanted = [...slot.keys()].filter((s) => !isExtra(s)).sort((a, b) => rank(slot[a]) - rank(slot[b]) || a - b);
  for (const s of wanted) {
    if (partner[s] >= 0 || serve(s, false) || (rank(slot[s]) === 0 && serve(s, true))) kept.add(s);
  }

  const pi = new Array<number>(n).fill(0);
  const orderOf = new Map<string, number>();
  const key = (i: number, j: number) => (i < j ? `${i}-${j}` : `${j}-${i}`);
  partner.forEach((t, s) => {
    if (t < 0) return;
    pi[slot[s]]++;
    if (s < t) orderOf.set(key(slot[s], slot[t]), (orderOf.get(key(slot[s], slot[t])) ?? 0) + 1);
  });
  const order = g.bonds.map(([i, j]) => 1 + (orderOf.get(key(i, j)) ?? 0));

  const q = new Array<number>(n).fill(0);
  const open: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = sigma[i] + pi[i];
    if (el[i] === "N") q[i] = v - 3;
    else if (el[i] === "O") q[i] = v - 2;
    else if (el[i] === "C" || el[i] === "Si") {
      if (v !== 4) open.push(i);
    } else if (el[i] === "S" || el[i] === "Se") q[i] = sigma[i] <= 2 ? v - 2 : sigma[i] === 3 && pi[i] === 0 ? 1 : 0;
    else if (el[i] === "P") q[i] = sigma[i] === 4 && pi[i] === 0 ? 1 : sigma[i] <= 3 ? v - 3 : 0;
    else if (["F", "Cl", "Br", "I"].includes(el[i])) q[i] = sigma[i] === 0 ? -1 : 0;
    else if (el[i] === "B") q[i] = sigma[i] === 4 ? -1 : 0;
    else if (METALS.has(el[i])) q[i] = 0; // not told by the graph
    if (["N", "O"].includes(el[i]) && Math.abs(q[i]) > 1) open.push(i);
  }

  const rings = findRings(nbr);
  const ring = new Array<number>(n).fill(0);
  for (const r of rings) for (const a of r) if (!ring[a] || r.length < ring[a]) ring[a] = r.length;

  // Aromatic: 4n + 2 pi electrons in a five- or six-ring, or in two or more fused rings of sp2 atoms (flavin, azulene).
  const aromatic = new Array<boolean>(n).fill(false);
  const doubleTo = (i: number) => nbr[i].filter((j) => (orderOf.get(key(i, j)) ?? 0) > 0);
  const electrons = g.atoms.map((_, a) => {
    if (!ring[a]) return NaN;
    if (pi[a] === 1 && !hyper[a]) {
      const [b] = doubleTo(a);
      if (ring[b]) return 1;
      return el[b] === "C" ? NaN : 0;
    }
    if (pi[a] !== 0) return NaN;
    return (el[a] === "N" && sigma[a] <= 3) || (["O", "S", "Se"].includes(el[a]) && sigma[a] === 2) ? 2 : NaN;
  });
  const flat = rings.filter((r) => r.length >= 5 && r.length <= 7 && r.every((a) => !Number.isNaN(electrons[a])));
  const total = (atoms: Iterable<number>) => [...atoms].reduce((t, a) => t + electrons[a], 0);
  for (const r of flat) if (r.length < 7 && total(r) === 6) for (const a of r) aromatic[a] = true;
  const fused = (a: Set<number>, r: number[]) => r.filter((x) => a.has(x)).length === 2;
  for (const start of flat) {
    if (start.every((a) => aromatic[a])) continue;
    const union = new Set(start);
    for (let grown = true; grown; ) {
      const next: number[] | undefined = flat.find((r) => fused(union, r));
      grown = next !== undefined;
      if (next) for (const a of next) union.add(a);
      if (next && total(union) % 4 === 2) {
        for (const a of union) aromatic[a] = true;
        break;
      }
    }
  }
  return { atoms: g.atoms, bonds: g.bonds, nbr, pi, q, order, rings, ring, aromatic, open };
}
