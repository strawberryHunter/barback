/** One call from a molecule to its Martini 3 beads: published model when there is one, otherwise mapping and types by example. */
import mapnetFile from "../data/mapnet.json";
import netFile from "../data/typenet.json";
import treesFile from "../data/typetrees.json";
import weightFile from "../data/weights.json";
import { isomorphism } from "./graph";
import { marginals } from "./lattice";
import type { LibraryMolecule } from "./library";
import { readMapNet, tileScores, type MapNet, type MapNetFile } from "./mapnet";
import { FEATURES, mappingProblem, rankScored, sampleOf, teachesMapping, scores, solveScored, TileCounts, type Problem } from "./mapping";
import type { Chem } from "./perceive";
import { atomLabels, tileId, type Tile } from "./tiles";
import { beadGraph, netGraph, netTypes, readTypeNet, type TypeNet, type TypeNetFile } from "./typenet";
import { readTypeTrees, treeTypes, type TypeTrees, type TypeTreesFile } from "./typetrees";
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
  /** the published topology writes this bead as a virtual site (published models only) */
  site?: boolean;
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
  /** scores the tiles of a molecule; without it the weights of the log-linear model do */
  mapnet: MapNet | null;
  weights: Float64Array;
  typed: TypedBead[];
  /** the two models that name bead types; without either of them the similar beads decide */
  net: TypeNet | null;
  trees: TypeTrees | null;
}

export function createEngine(molecules: readonly LibraryMolecule[]): Engine {
  const counts = new TileCounts();
  for (const m of molecules) if (teachesMapping(m)) counts.add(sampleOf(m));
  const table = weightFile.features as Record<string, number>;
  const weights = Float64Array.from(FEATURES, (f) => {
    if (!(f in table)) throw new Error(`src/data/weights.json has no weight for "${f}": run scripts/train_mapping.ts -- --write`);
    return table[f];
  });
  return { molecules, counts, mapnet: readMapNet(mapnetFile as unknown as MapNetFile), weights, typed: typedBeads(molecules), net: readTypeNet(netFile as unknown as TypeNetFile), trees: readTypeTrees(treesFile as unknown as TypeTreesFile) };
}

/** How good a bead every tile of the molecule is. */
const scoreTiles = (problem: Problem, engine: Pick<Engine, "mapnet" | "weights">): Float64Array => (engine.mapnet ? tileScores(engine.mapnet, problem) : scores(problem.rows, engine.weights));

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
  // the small-molecule set is the reference; then the solvents, the metabolome, the ionizable lipids, the steroids and the amino acids
  const rank = { sm: 0, sol: 1, met: 2, lip: 3, ste: 4, aa: 5 };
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
    return { ...tiles[k], w0: own(b.w0), h0: own(b.h0), type: b.type, charge: charges[k], centreOf, site: b.site, votes: [], mappingProbability: 1 };
  });
}

export interface AutoMapOptions {
  /** published molecules that must not be used, neither as an answer nor as evidence (tests of the method) */
  skip?: (molecule: number) => boolean;
  /** predict even when there is a published model */
  predict?: boolean;
}

/**
 * The types that fit a bead, the best first: the mean of what the network and the trees say. The votes of the published
 * beads that look like it are told beside them, as evidence to look at, and decide only for an engine without the two
 * models: in the tests that leave molecules out (validation/benchmark-*.json) the mean is right more often without them.
 * Only Q and D beads carry a charge.
 */
export function typeTile(chem: Chem, tile: Tile, charge: number, engine: Engine, skip?: (molecule: number) => boolean): Vote[] {
  const profile = { ...beadProfile(chem, tile), charge };
  const votes = voteTypes(profile, engine.typed, undefined, skip);
  const fits = votes.filter((v) => ["Q", "D"].includes(splitType(v.type).family) === (charge !== 0));
  const list = fits.length ? fits : votes;
  const total = list.reduce((t, v) => t + v.part, 0);
  const similar = list.map((v) => ({ ...v, part: v.part / total }));
  if (!engine.net || !engine.trees) return similar;
  const graph = beadGraph(chem, tile, charge);
  const nGraph = netGraph(chem, tile, charge);
  const said = new Map<string, { byNetwork: number; byTrees: number }>();
  netTypes(engine.net, nGraph).forEach((p, i) => said.set(engine.net!.types[i], { byNetwork: p, byTrees: 0 }));
  treeTypes(engine.trees, graph).forEach((p, i) => said.set(engine.trees!.types[i], { byNetwork: said.get(engine.trees!.types[i])?.byNetwork ?? 0, byTrees: p }));
  const seen = new Map(similar.map((v) => [v.type, v]));
  return [...new Set([...seen.keys(), ...said.keys()])]
    .flatMap((type): Vote[] => {
      const { byNetwork, byTrees } = said.get(type) ?? { byNetwork: 0, byTrees: 0 };
      const like = seen.get(type);
      return like || byNetwork + byTrees > 0 ? [{ type, part: (byNetwork + byTrees) / 2, bySimilar: like?.part ?? 0, byNetwork, byTrees, votesCount: false, beads: like?.beads ?? [] }] : [];
    })
    .sort((a, b) => b.part - a.part);
}

/**
 * The beads for a set of tiles, in the order of their first atom: charge, type by vote, and a site at the centre of
 * every sugar ring. `probability` is that of each tile, `typeOf` gives the votes for a tile with its charge.
 */
export function beadsOfTiles(chem: Chem, tiles: readonly Tile[], probability: readonly number[], typeOf: (tile: Tile, charge: number) => Vote[]): BeadChoice[] {
  const order = tiles.map((_, i) => i).sort((a, b) => Math.min(...tiles[a].atoms) - Math.min(...tiles[b].atoms) || a - b);
  const sorted = order.map((i) => tiles[i]);
  const charges = beadCharges(chem, sorted);
  const beads: BeadChoice[] = sorted.map((t, k) => {
    const votes = typeOf(t, charges[k]);
    return { ...t, w0: [], h0: [], type: votes[0].type, charge: charges[k], centreOf: [], votes, mappingProbability: probability[order[k]] };
  });
  for (const ring of sugarRings(chem)) {
    const centreOf = beadsOfRing(ring, sorted);
    if (centreOf.length >= 3) beads.push({ atoms: [], shared: [], w0: [], h0: [], type: "TC4", charge: 0, centreOf, votes: [], mappingProbability: 1 });
  }
  return beads;
}

export function autoMap(chem: Chem, engine: Engine, options: AutoMapOptions = {}): AutoMap {
  const matches = findPublished(chem, engine.molecules).filter((m) => !options.skip?.(engine.molecules.indexOf(m.molecule)));
  const match = matches[0] ?? null;
  if (match?.sameHydrogens && !options.predict) return { beads: publishedMap(chem, match), origin: "published", match, coverProbability: 1, covers: 1 };
  const problem = mappingProblem(chem, engine.counts);
  const { tiles, probability, coverProbability, covers } = solveScored(problem, scoreTiles(problem, engine));
  return { beads: beadsOfTiles(chem, tiles, probability, (t, charge) => typeTile(chem, t, charge, engine, options.skip)), origin: "predicted", match, coverProbability, covers };
}

export interface RankedMap {
  beads: BeadChoice[];
  /** probability of the mapping among all the molecule allows, with the ones its symmetry makes of it */
  probability: number;
}

/** The most probable mappings of a molecule with their bead types, the best first, whether or not a model is published. */
export function rankedMaps(chem: Chem, engine: Engine, wanted = 6): { maps: RankedMap[]; covers: number } {
  const problem = mappingProblem(chem, engine.counts);
  const score = scoreTiles(problem, engine);
  const { p } = marginals(problem.lattice, score);
  const at = new Map(problem.tiles.map((t, i) => [t, i]));
  const { logZ } = marginals(problem.lattice, new Float64Array(problem.rows.length));
  // the likely mappings have most of their beads in common, and typing a bead is what takes the time
  const votes = new Map<string, Vote[]>();
  const typeOf = (tile: Tile, charge: number) => {
    const key = `${tileId(tile)}/${charge}`;
    const known = votes.get(key) ?? typeTile(chem, tile, charge, engine);
    votes.set(key, known);
    return known;
  };
  return {
    maps: rankScored(chem, problem, score, wanted).map(({ tiles, probability }) => ({
      beads: beadsOfTiles(chem, tiles, tiles.map((t) => Math.min(1, p[at.get(t)!])), typeOf),
      probability,
    })),
    covers: Math.exp(logZ),
  };
}
