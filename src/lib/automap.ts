/** One call from a molecule to its Martini 3 beads: published model when there is one, otherwise mapping and types by example. */
import weightFile from "../data/weights.json";
import { isomorphism } from "./graph";
import type { LibraryMolecule } from "./library";
import { FEATURES, mappingProblem, sampleOf, solve, TileCounts } from "./mapping";
import type { Chem } from "./perceive";
import { atomLabels, type Tile } from "./tiles";
import { beadProfile, splitType, typedBeads, voteTypes, type TypedBead, type Vote } from "./typing";

export interface BeadChoice {
  /** heavy atoms, ascending; empty for a site that only marks the centre of other beads */
  atoms: number[];
  /** the ones shared with another bead: half the weight each, without their hydrogens */
  shared: number[];
  /** atoms without weight in the bead position, and atoms whose hydrogens have none (published models only) */
  w0: number[];
  h0: number[];
  type: string;
  /** formal charge (e) */
  charge: number;
  /** beads (numbers in this list) whose centre is the position, for a bead without atoms */
  centreOf: number[];
  /** how the type was chosen, best first; empty for a published model */
  votes: Vote[];
  /** probability of this group of atoms among all mappings of the molecule; 1 for a published model */
  mappingProbability: number;
}

export interface Match {
  molecule: LibraryMolecule;
  /** atom of the published molecule for each atom of the input */
  map: number[];
  /** false when the bonds are the same but hydrogens, and so the charge, differ */
  sameHydrogens: boolean;
}

export interface AutoMap {
  beads: BeadChoice[];
  origin: "published" | "predicted";
  match: Match | null;
  /** probability of the whole mapping; 1 for a published model */
  coverProbability: number;
  /** how many ways the heavy atoms can be cut into beads at all; 1 for a published model */
  covers: number;
}

export interface Engine {
  molecules: readonly LibraryMolecule[];
  counts: TileCounts;
  weights: Float64Array;
  typed: TypedBead[];
}

export function createEngine(molecules: readonly LibraryMolecule[]): Engine {
  const counts = new TileCounts();
  for (const m of molecules) counts.add(sampleOf(m));
  const table = weightFile.features as Record<string, number>;
  const weights = Float64Array.from(FEATURES, (f) => {
    if (!(f in table)) throw new Error(`src/data/weights.json has no weight for "${f}": run scripts/train_mapping.ts -- --write`);
    return table[f];
  });
  return { molecules, counts, weights, typed: typedBeads(molecules) };
}

/** Published models of this molecule: same atoms, bonds and hydrogens first, then the same skeleton with other hydrogens. */
export function findPublished(chem: Chem, molecules: readonly LibraryMolecule[]): Match[] {
  const out: Match[] = [];
  const full = (c: Chem) => atomLabels(c).fine;
  const mine = full(chem);
  for (const molecule of molecules) {
    if (molecule.chem.atoms.length !== chem.atoms.length || molecule.chem.bonds.length !== chem.bonds.length) continue;
    const exact = isomorphism(mine, chem.nbr, full(molecule.chem), molecule.chem.nbr);
    if (exact) {
      out.push({ molecule, map: exact, sameHydrogens: true });
      continue;
    }
    const loose = isomorphism(chem.atoms.map((a) => a.el), chem.nbr, molecule.chem.atoms.map((a) => a.el), molecule.chem.nbr);
    if (loose) out.push({ molecule, map: loose, sameHydrogens: false });
  }
  // the small-molecule set is the reference; then the solvents, the metabolome and the ionizable lipids
  const rank = { sm: 0, sol: 1, met: 2, lip: 3 };
  return out.sort((a, b) => Number(b.sameHydrogens) - Number(a.sameHydrogens) || rank[a.molecule.src] - rank[b.molecule.src]);
}

/**
 * Charge of each bead: the formal charges of its atoms. Where a charge is spread over several atoms (carboxylate,
 * phosphate, guanidinium) the perception puts it on one of them; it then belongs to the bead with most of those atoms.
 */
export function beadCharges(chem: Chem, tiles: readonly Tile[]): number[] {
  const labels = atomLabels(chem).fine;
  const charge = new Array<number>(tiles.length).fill(0);
  chem.q.forEach((q, a) => {
    if (!q) return;
    // the atoms the charge is spread over: a, the atom next to it and the like atoms on that one
    let group = [a];
    if (/[pm]$/.test(labels[a])) {
      const centre = chem.nbr[a].find((x) => chem.nbr[x].some((y) => y !== a && labels[y].slice(-1) === labels[a].slice(-1))) ?? chem.nbr[a][0];
      group = [centre, ...chem.nbr[centre].filter((y) => labels[y].slice(-1) === labels[a].slice(-1))];
    }
    let best = -1;
    let most = 0;
    tiles.forEach((t, k) => {
      const n = group.reduce((s, x) => s + (t.atoms.includes(x) ? (t.shared.includes(x) ? 0.5 : 1) : 0), 0) + (t.atoms.includes(a) ? 0.1 : 0);
      if (n > most) {
        most = n;
        best = k;
      }
    });
    if (best >= 0) charge[best] += q;
  });
  return charge;
}

/** Rings of sugars and nucleosides: five or six sp3 atoms, one of them O, with two or more N or O bonded to the ring. */
export function sugarRings(chem: Chem): number[][] {
  return chem.rings.filter((r) => {
    if (r.length !== 5 && r.length !== 6) return false;
    if (r.filter((a) => chem.atoms[a].el === "O").length !== 1 || r.some((a) => chem.pi[a] || (chem.atoms[a].el !== "C" && chem.atoms[a].el !== "O"))) return false;
    const outside = r.flatMap((a) => (chem.atoms[a].el === "C" ? chem.nbr[a].filter((b) => !r.includes(b)) : []));
    return outside.filter((b) => ["O", "N"].includes(chem.atoms[b].el)).length >= 2;
  });
}

/** Bead with most weight in a ring, for each part of it: the beads that a ring centre is built from. */
const beadsOfRing = (ring: readonly number[], tiles: readonly Tile[]) => tiles.flatMap((t, k) => (t.atoms.some((a) => ring.includes(a) && !t.shared.includes(a)) ? [k] : []));

export function publishedMap(chem: Chem, match: Match): BeadChoice[] {
  const { molecule, map } = match;
  const back = new Map(map.map((theirs, mine) => [theirs, mine]));
  const own = (list: readonly number[]) => list.map((a) => back.get(a)!).sort((x, y) => x - y);
  const count = new Array<number>(molecule.chem.atoms.length).fill(0);
  for (const b of molecule.beads) for (const a of b.atoms) count[a]++;
  const tiles = molecule.beads.map((b) => ({ atoms: own(b.atoms), shared: own(b.atoms.filter((a) => count[a] > 1)) }));
  const charges = beadCharges(chem, tiles);
  const rings = sugarRings(chem);
  return molecule.beads.map((b, k) => {
    let centreOf: number[] = [];
    if (!b.atoms.length) centreOf = b.centreOf.length ? b.centreOf : rings.length ? beadsOfRing(rings.shift()!, tiles) : [];
    return { ...tiles[k], w0: own(b.w0), h0: own(b.h0), type: b.type, charge: charges[k], centreOf, votes: [], mappingProbability: 1 };
  });
}

export interface AutoMapOptions {
  /** published molecules that must not be used, neither as an answer nor as evidence (tests of the method) */
  skip?: (molecule: number) => boolean;
  /** predict even when there is a published model */
  predict?: boolean;
}

export function typeTile(chem: Chem, tile: Tile, charge: number, engine: Engine, skip?: (molecule: number) => boolean): Vote[] {
  const profile = { ...beadProfile(chem, tile), charge };
  const votes = voteTypes(profile, engine.typed, undefined, skip);
  // only Q and D beads carry a charge
  const fits = votes.filter((v) => ["Q", "D"].includes(splitType(v.type).family) === (charge !== 0));
  const list = fits.length ? fits : votes;
  const total = list.reduce((t, v) => t + v.part, 0);
  return list.map((v) => ({ ...v, part: v.part / total }));
}

export function autoMap(chem: Chem, engine: Engine, options: AutoMapOptions = {}): AutoMap {
  const matches = findPublished(chem, engine.molecules).filter((m) => !options.skip?.(engine.molecules.indexOf(m.molecule)));
  const match = matches[0] ?? null;
  if (match?.sameHydrogens && !options.predict) return { beads: publishedMap(chem, match), origin: "published", match, coverProbability: 1, covers: 1 };
  const problem = mappingProblem(chem, engine.counts);
  const { tiles, probability, coverProbability, covers } = solve(problem, engine.weights);
  // beads in the order of their first own atom
  const order = tiles.map((_, i) => i).sort((a, b) => Math.min(...tiles[a].atoms) - Math.min(...tiles[b].atoms) || a - b);
  const sorted = order.map((i) => tiles[i]);
  const charges = beadCharges(chem, sorted);
  const beads: BeadChoice[] = sorted.map((t, k) => {
    const votes = typeTile(chem, t, charges[k], engine, options.skip);
    return { ...t, w0: [], h0: [], type: votes[0].type, charge: charges[k], centreOf: [], votes, mappingProbability: probability[order[k]] };
  });
  for (const ring of sugarRings(chem)) {
    const centreOf = beadsOfRing(ring, sorted);
    if (centreOf.length >= 3) beads.push({ atoms: [], shared: [], w0: [], h0: [], type: "TC4", charge: 0, centreOf, votes: [], mappingProbability: 1 });
  }
  return { beads, origin: "predicted", match, coverProbability, covers };
}
