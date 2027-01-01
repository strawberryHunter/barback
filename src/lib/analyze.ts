/**
 * One call: the text of a structure file goes in, the Martini 3 model and the files to run it come out.
 * The page, the command line and the MCP server all use this, so they always say the same thing.
 */
import { autoMap, createEngine, findPublished, publishedMap, rankedMaps, typeTile, type AutoMap, type BeadChoice, type Engine, type Match } from "./automap";
import { place } from "./depict";
import { beadTypes, splitType, type Vote } from "./typing";
import { measure, readBonded, refine, type BondedTerm } from "./bonded";
import { beadPositions, distance, massOf, radiusOfGyration } from "./geometry";
import { makeWhole, readFrames, type Frames } from "./trajectory";
import { atomRadius, beadRadius, DEFAULT_PROBE, sasa } from "./sasa";
import { keyOf, library, SOURCES, topologyUrl, type SourceKey } from "./library";
import { sameMapping } from "./compare";
import fitted from "../data/logp.json";
import { estimateLogP, RT_LN10, type LogPModel } from "./logp";
import { formatOf, readStructure, readStructures, type RawAtom, type RawStructure } from "./formats/structure";
import { prepare, type InputMolecule, type Kind } from "./input";
import type { Point } from "./layout";
import type { Chem } from "./perceive";
import { beadName, writeGro, writeItp, writeMap, writeNdx, type Bead, type VirtualSite, type WriteInput } from "./writers";

export interface Files {
  ndx: string;
  map: string;
  itp: string;
  gro: string;
}

export interface Evidence {
  /** the published molecule a vote leans on: its key in the library, its short name and its name */
  key: string;
  id: string;
  name: string;
  src: SourceKey;
  /** the atoms of the bead there */
  atoms: number[];
  /** how similar its bead is to this one, 0 to 1 */
  similarity: number;
}

export interface BeadDetail {
  /** probability that these atoms are one bead, over all mappings of the molecule */
  mappingProbability: number;
  /**
   * the types that fit, the best first: `part` is the mean of what the similar published beads and the network say. For
   * a published model it is what the beads of the other published molecules say: the network has learned from this one.
   */
  votes: { type: string; part: number; bySimilar: number; byNetwork: number | null; byTrees: number | null; votesCount: boolean; evidence: Evidence[] }[];
}

/** One way to cut the molecule into beads, with the type each bead would get. */
export interface MappingOption {
  /** true for the mapping of the published model */
  published: boolean;
  /** how likely it is among all the mappings the molecule allows, its mirror images included; null when it is not among the likely ones */
  probability: number | null;
  beads: Pick<Bead, "atoms" | "centreOf" | "type">[];
}

/** What a person chose in place of what Barback proposes, for one molecule of the file. */
export interface Choice {
  /** number of the mapping in `mappings`; 0 is the one Barback proposes */
  mapping: number;
  /** bead types set by hand, by the number of the bead in that mapping */
  types: Record<number, string>;
}

export interface MoleculeResult {
  name: string;
  kind: Kind;
  /** molecular formula in Hill order */
  formula: string;
  chem: Chem;
  beads: Bead[];
  /** how the type was chosen and how likely the atoms of each bead are */
  detail: BeadDetail[];
  origin: AutoMap["origin"];
  /** the mappings to choose from, the proposed one first; empty unless they were asked for */
  mappings: MappingOption[];
  /** the one that was used, as a number in `mappings` */
  mapping: number;
  /** the type Barback proposed, for each bead whose type was set by hand */
  proposed: Record<number, string>;
  /** the beads without a mass of their own, whose place follows from other beads: as written in the topology, or for a model opened by its name as the published topology has them */
  sites: VirtualSite[];
  /** the published molecule this one was recognised as, when there is one */
  match: { id: string; name: string; src: SourceKey; cite: string; doi: string; sameHydrogens: boolean; topology: string | null } | null;
  coverProbability: number;
  /** how many ways the atoms could be cut into beads */
  covers: number;
  /** bead positions (Angstrom); empty when the file holds no positions */
  positions: [number, number, number][];
  /** heavy-atom positions (Angstrom) and the names of the atoms, for drawing */
  xyz: [number, number, number][];
  /** where the heavy atoms go in a flat drawing, in bond lengths; null unless it was asked for */
  flat: Point[] | null;
  atomNames: string[];
  /** radius of gyration of the atoms and of the beads (nm), when positions are there */
  rgAA: number | null;
  rgCG: number | null;
  /** solvent accessible surface (nm^2) of the atoms and of the beads, probe 0.191 nm */
  sasaAA: number | null;
  sasaCG: number | null;
  /** the published surfaces of this molecule (nm^2), where the library holds them */
  sasaPublished: { aa: number; cg: number } | null;
  /** how much the molecule prefers octanol over water */
  logP: {
    /** from the bead types, fitted on the published models: kJ/mol and log P */
    dG: number;
    value: number;
    /** one standard error of that fit, from leaving molecules out */
    sd: number;
    /** bead groups the fit never saw, which make the number worth less */
    unknown: string[];
    /** true when the answer is one the fit can be trusted for */
    trusted: boolean;
    /** what the fit covers, as log P */
    covers: { min: number; max: number };
    /** the free energy simulated for the published model, kJ/mol, and the same as log P */
    publishedDG: number | null;
    published: number | null;
    /** the measured log P the library holds for this molecule, and where it is from */
    measured: number | null;
    reference: string | null;
  };
  files: Files | null;
  /** bond lengths and angles of the beads over an atomistic trajectory, when one was given */
  bonded: Bonded | null;
  notes: string[];
}

/** What an atomistic trajectory says about the bonds and angles of the beads. */
export interface Bonded {
  /** the file the frames are from, and how many there are */
  file: string;
  frames: number;
  /** K */
  temperature: number;
  /** lengths in nm, angles in degrees */
  terms: BondedTerm[];
  /** the topology with the measured lengths, angles and force constants */
  itp: string;
  notes: string[];
}

export interface Analysis {
  /** `library` stands for a published model that was opened by its name, without a file */
  file: { name: string; format: RawStructure["format"] | "library"; title: string; notes: string[] };
  molecules: MoleculeResult[];
}

const HILL = (counts: Map<string, number>) => {
  const rest = [...counts.keys()].filter((el) => el !== "C" && el !== "H").sort();
  const order = counts.has("C") ? ["C", ...(counts.has("H") ? ["H"] : []), ...rest] : [...(counts.has("H") ? ["H"] : []), ...rest];
  return order.map((el) => `${el}${counts.get(el)! > 1 ? counts.get(el) : ""}`).join("");
};

export function formulaOf(chem: Chem): string {
  const counts = new Map<string, number>();
  for (const a of chem.atoms) {
    counts.set(a.el, (counts.get(a.el) ?? 0) + 1);
    if (a.nH) counts.set("H", (counts.get("H") ?? 0) + a.nH);
  }
  return HILL(counts);
}

/**
 * The names to show for the atoms `which` of a file. A file that calls every oxygen O and every carbon C (Open Babel
 * writes PDB and MOL2 files that way) tells no two atoms apart, so a bare element that comes more than once gets the
 * number of the atom in the file: O1, O4, C12. The files Barback writes keep the names of the file, because the way
 * back finds the atoms by them.
 */
export function shownNames(atoms: readonly { name: string; el: string }[], which: readonly number[]): string[] {
  const times = new Map<string, number>();
  for (const i of which) times.set(atoms[i].name, (times.get(atoms[i].name) ?? 0) + 1);
  return which.map((i) => {
    const { name, el } = atoms[i];
    return name.toUpperCase() === el.toUpperCase() && (times.get(name) ?? 0) > 1 ? `${name}${i + 1}` : name;
  });
}

/**
 * A name for the molecule that a person can read: the published name when it was recognised, else the name the file
 * gives the molecule. A residue code of up to five capitals (IBP, ATP) gives way to the title of the file, which is
 * usually the name of the compound. A title that is only a number gives way to the name of the file.
 */
export function nameOf(m: Pick<InputMolecule, "name">, mapped: Pick<AutoMap, "match">, fallback: string, title: string): string {
  if (mapped.match?.sameHydrogens) return mapped.match.molecule.name || mapped.match.molecule.id;
  // a file from a database calls the molecule by its number there (PubChem writes "2244" for aspirin): no name to read
  // nor are the words programs write when they do not know the molecule (Open Babel: UNL, UNL1)
  const isNoName = (text: string) => /^\d+$/.test(text.trim()) || /^(UNL\d*|UNK|LIG|MOL)$/.test(text.trim());
  const code = /^[A-Z0-9]{1,5}$/.test(m.name);
  if ((!m.name || code) && title.length > 3 && !isNoName(title)) return title;
  return (isNoName(m.name) ? "" : m.name) || fallback;
}

function filesOf(input: WriteInput, positions: [number, number, number][]): { files: Files; notes: string[]; sites: VirtualSite[] } {
  const itp = writeItp(input, positions);
  return {
    files: { ndx: writeNdx(input), map: writeMap(input), itp: itp.text, gro: writeGro(input, positions) },
    notes: itp.notes,
    sites: itp.sites,
  };
}

/** The free-energy sum fitted on the published models (scripts/fit_logp.ts). */
const MODEL = fitted as LogPModel;

export interface AnalyzeOptions {
  /** the engine to use; one is built from the shipped library when none is given (about a second) */
  engine?: Engine;
  /** map the molecule even when a published model exists, to see what the method would say */
  predict?: boolean;
  /** points per sphere in the surface calculation; 960 is within 0.2 % of gmx sasa, 4800 within 0.1 % */
  points?: number;
  /** how many mappings to list for a molecule, besides a published one; none when left out */
  alternatives?: number;
  /** what a person chose, by the number of the molecule in the file */
  choices?: Record<number, Choice>;
  /** for a molecule with a published model: also say which types the beads of the other published molecules suggest */
  compare?: boolean;
  /** also place the atoms for a flat drawing */
  flat?: boolean;
  /** the title of the file, used when the molecule has only a residue code for a name */
  title?: string;
  /** an atomistic trajectory of the same atoms in the same order, as text, and the temperature it ran at (K; 300 when left out) */
  trajectory?: { text: string; filename: string; temperature?: number };
}

const REAL_TYPES = new Set(["R", "S", "T"].flatMap(beadTypes));

/** The mappings a person can choose from: the proposed one first, published or predicted, then the likely others. */
function listMappings(chem: Chem, mapped: AutoMap, engine: Engine, wanted: number): { options: MappingOption[]; beads: BeadChoice[][] } {
  const { maps } = rankedMaps(chem, engine, wanted);
  const own = mapped.beads.filter((b) => b.atoms.length);
  const same = maps.findIndex((m) => sameMapping(chem, m.beads.filter((b) => b.atoms.length), own));
  const others = maps.filter((_, i) => i !== same);
  const published = mapped.origin === "published";
  return {
    options: [
      { published, probability: same >= 0 ? maps[same].probability : published ? null : mapped.coverProbability, beads: mapped.beads },
      ...others.map((m) => ({ published: false, probability: m.probability, beads: m.beads })),
    ],
    beads: [mapped.beads, ...others.map((m) => m.beads)],
  };
}

/** Everything Barback says about one molecule. `published` forces a model of the library instead of looking for one. */
function resultOf(m: InputMolecule, atoms: readonly RawAtom[], base: string, engine: Engine, options: AnalyzeOptions, choice?: Choice, published?: Match, frames?: Frames | null): MoleculeResult {
  const nothing = { mappings: [], mapping: 0, proposed: {}, sites: [], bonded: null };
  if (m.kind !== "molecule")
    return {
      name: m.name,
      kind: m.kind,
      formula: formulaOf(m.chem),
      chem: m.chem,
      beads: [],
      detail: [],
      origin: "predicted" as const,
      ...nothing,
      match: null,
      coverProbability: 0,
      covers: 0,
      positions: [],
      xyz: m.xyz,
      flat: null,
      atomNames: shownNames(atoms, m.heavy),
      rgAA: null,
      rgCG: null,
      sasaAA: null,
      sasaCG: null,
      sasaPublished: null,
      logP: { dG: 0, value: 0, sd: MODEL.loo.rmse / RT_LN10, unknown: [], trusted: false, covers: { min: MODEL.range.min / RT_LN10, max: MODEL.range.max / RT_LN10 }, publishedDG: null, published: null, measured: null, reference: null },
      files: null,
      notes: m.notes,
    };
  const mapped: AutoMap = published
    ? { beads: publishedMap(m.chem, published), origin: "published", match: published, coverProbability: 1, covers: 1 }
    : autoMap(m.chem, engine, { predict: options.predict });
  const notes = [...m.notes];
  let list: ReturnType<typeof listMappings> = { options: [], beads: [] };
  if (options.alternatives) {
    try {
      list = listMappings(m.chem, mapped, engine, options.alternatives);
    } catch (error) {
      // the published model stands without them; a molecule that has to be mapped has failed above already
      notes.push(`other mappings were not worked out: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const mapping = choice?.mapping ?? 0;
  if (mapping && !list.beads[mapping]) throw new Error(`${m.name}: there is no mapping ${mapping}, only ${list.beads.length}`);
  const chosen = mapping ? list.beads[mapping] : mapped.beads;
  const origin = mapping ? ("predicted" as const) : mapped.origin;
  // of beads that look the same the one in the smallest molecule is shown, once
  const evidenceOf = (votes: Vote[]): BeadDetail["votes"] =>
    votes.slice(0, 6).map((v) => ({
      type: v.type,
      part: v.part,
      bySimilar: v.bySimilar ?? v.part,
      byNetwork: v.byNetwork ?? null,
      byTrees: v.byTrees ?? null,
      votesCount: v.votesCount ?? true,
      evidence: [...new Map(v.beads.slice(0, 60).map(([index, similarity]) => [engine.typed[index].twin, similarity]))].slice(0, 4).map(([index, similarity]) => {
        const { molecule, atoms } = engine.typed[index];
        const source = engine.molecules[molecule];
        return { key: keyOf(source), id: source.id, name: source.name, src: source.src, atoms, similarity };
      }),
    }));
  // the published model of this molecule, in any of its charge states, is no evidence for itself
  const own = origin === "published" && options.compare ? new Set(findPublished(m.chem, engine.molecules).map((x) => engine.molecules.indexOf(x.molecule))) : null;
  const votesOf = (b: BeadChoice): Vote[] => (own && b.atoms.length ? typeTile(m.chem, b, b.charge, { ...engine, net: null }, (k) => own.has(k)) : b.votes);
  const proposed: Record<number, string> = {};
  const beads: Bead[] = chosen.map((b) => ({ atoms: b.atoms, shared: b.shared, w0: b.w0, h0: b.h0, centreOf: b.centreOf, site: b.site, type: b.type, charge: b.charge }));
  for (const [key, type] of Object.entries(choice?.types ?? {})) {
    const bead = beads[Number(key)];
    if (!bead) throw new Error(`${m.name}: there is no bead ${Number(key) + 1} to give a type to`);
    if (!REAL_TYPES.has(type)) throw new Error(`"${type}" is not a Martini 3 bead type`);
    if (type === bead.type) continue;
    proposed[Number(key)] = bead.type;
    bead.type = type;
    const charged = ["Q", "D"].includes(splitType(type).family);
    if (charged !== (bead.charge !== 0))
      notes.push(`${beadName(bead, Number(key), m.chem)} is typed ${type}, ${charged ? "a type for charged beads, but its atoms carry no charge" : `but its atoms carry a charge of ${bead.charge > 0 ? "+" : ""}${bead.charge}`}`);
  }
  const name = nameOf(m, mapped, base, options.title ?? "");
  const hydrogenXyz = atoms.map((a) => a.xyz);
  const input: WriteInput = {
    name: (mapped.match?.sameHydrogens ? mapped.match.molecule.id : base).slice(0, 5).toUpperCase(),
    chem: m.chem,
    beads,
    hydrogens: m.hydrogens,
    atomNames: atoms.map((a) => a.name),
    heavyNumbers: m.heavy.map((k) => k + 1),
    hydrogenNumbers: atoms.map((_, k) => k + 1),
    xyz: m.xyz,
    hydrogenXyz,
  };
  const positions = m.xyz.length ? beadPositions(beads, m.xyz, m.hydrogens, hydrogenXyz) : [];
  const written = positions.length ? filesOf(input, positions) : null;
  const source = mapped.match?.sameHydrogens ? SOURCES[mapped.match.molecule.src] : null;
  const masses = m.chem.atoms.map((a) => massOf(a.el) + a.nH * massOf("H"));
  // the surface of the atoms (hydrogens included) and of the beads, both with the Martini water probe
  const all = m.heavy.flatMap((i, k) => (m.xyz.length ? [{ xyz: m.xyz[k], el: atoms[i].el }, ...m.hydrogens[k].map((h) => ({ xyz: hydrogenXyz[h], el: "H" }))] : []));
  const sasaAA = m.xyz.length ? sasa(all.map((a) => a.xyz.map((v) => v / 10)), all.map((a) => atomRadius(a.el)), DEFAULT_PROBE, options.points ?? 960).total : null;
  const real = beads.filter((b) => b.atoms.length || b.centreOf?.length);
  const sasaCG = positions.length
    ? sasa(
        positions.filter((_, k) => beads[k].atoms.length || beads[k].centreOf?.length).map((p) => p.map((v) => v / 10)),
        real.map((b) => beadRadius(b.type)),
        DEFAULT_PROBE,
        options.points ?? 960,
      ).total
    : null;
  const known = mapped.match?.sameHydrogens ? mapped.match.molecule : null;
  const charges = beads.map((b) => b.charge);
  const guess = estimateLogP(beads.map((b) => b.type), charges, MODEL);
  return {
    name,
    kind: m.kind,
    formula: formulaOf(m.chem),
    chem: m.chem,
    beads,
    detail: chosen.map((b) => ({ mappingProbability: b.mappingProbability, votes: evidenceOf(votesOf(b)) })),
    origin,
    mappings: list.options,
    mapping,
    proposed,
    sites: written?.sites ?? beads.flatMap((b, bead): VirtualSite[] => (b.site || !b.atoms.length ? [{ bead, from: b.centreOf ?? [], kind: b.atoms.length ? "plane" : "centre" }] : [])),
    match: mapped.match
      ? {
          id: mapped.match.molecule.id,
          name: mapped.match.molecule.name,
          src: mapped.match.molecule.src,
          cite: SOURCES[mapped.match.molecule.src].cite,
          doi: SOURCES[mapped.match.molecule.src].doi,
          sameHydrogens: mapped.match.sameHydrogens,
          topology: topologyUrl(mapped.match.molecule),
        }
      : null,
    coverProbability: mapped.coverProbability,
    covers: mapped.covers,
    positions,
    xyz: m.xyz,
    flat: options.flat ? place(m.chem, m.xyz) : null,
    atomNames: shownNames(atoms, m.heavy),
    sasaAA,
    sasaCG,
    sasaPublished: known?.sasaAA && known.sasaCG ? { aa: known.sasaAA, cg: known.sasaCG } : null,
    logP: {
      dG: guess.dG,
      value: guess.logP,
      sd: guess.logPsd,
      unknown: guess.unknown,
      trusted: guess.inDomain,
      covers: { min: MODEL.range.min / RT_LN10, max: MODEL.range.max / RT_LN10 },
      publishedDG: known?.dGcg ?? null,
      published: typeof known?.dGcg === "number" ? known.dGcg / RT_LN10 : null,
      measured: known?.logPexp ?? null,
      reference: known?.ref ?? null,
    },
    rgAA: m.xyz.length ? radiusOfGyration(m.xyz, masses) / 10 : null,
    rgCG: positions.length ? radiusOfGyration(positions.filter((_, k) => beads[k].atoms.length), positions.map((_, k) => (beads[k].atoms.length ? 1 : 0)).filter(Boolean)) / 10 : null,
    files: written?.files ?? null,
    bonded: frames && written ? bondedOf(m, beads, positions, written.files.itp, frames, options.trajectory?.filename ?? "", options.trajectory?.temperature ?? 300) : null,
    notes: [...notes, ...(written?.notes ?? []), ...(source ? [`published model of ${mapped.match!.molecule.id}: ${source.cite}`] : [])],
  };
}

/**
 * The beads of one molecule in every frame of the trajectory, and from them its bond lengths and angles. The
 * frames hold the atoms of the file in the order of the file; a molecule the box cut in pieces is put together first.
 */
function bondedOf(m: InputMolecule, beads: readonly Bead[], positions: readonly (readonly number[])[], itp: string, frames: Frames, file: string, temperature: number): Bonded {
  const bonds: [number, number][] = [...m.chem.bonds.map(([i, j]): [number, number] => [m.heavy[i], m.heavy[j]]), ...m.hydrogens.flatMap((list, k) => list.map((h): [number, number] => [m.heavy[k], h]))];
  const mapped = frames.xyz.map((frame, f) => {
    const box = frames.box[f];
    const whole = box ? makeWhole(frame, bonds, box) : frame;
    if (f === 0) {
      const longest = Math.max(...bonds.map(([i, j]) => distance(whole[i], whole[j])));
      if (longest > 2.6) throw new Error(`two bonded atoms of ${m.name} are ${(longest / 10).toFixed(2)} nm apart in the first frame of ${file}: the trajectory must hold the atoms of the structure file in the same order${box ? "" : ", and whole molecules when it has no box"}`);
    }
    return beadPositions(beads, m.chem.atoms.map((_, k) => whole[m.heavy[k]]), m.hydrogens, whole);
  });
  const terms = measure(readBonded(itp), positions, mapped);
  const refined = refine(itp, terms, temperature, frames.xyz.length);
  const notes = [...refined.notes];
  if (frames.xyz.length < 50) notes.unshift(`${frames.xyz.length} frames are few: the spread, and with it the force constants, is rough`);
  return { file, frames: frames.xyz.length, temperature, terms, itp: refined.text, notes };
}

const MAX_BATCH = 50;

export function analyze(text: string, filename = "", options: AnalyzeOptions = {}): Analysis {
  const rawList = readStructures(text, filename);
  const engine = options.engine ?? createEngine(library());
  const base = (filename.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "") || rawList[0]?.title || "molecule";
  if (rawList.length > 1) {
    const batchNotes: string[] = [];
    const slice = rawList.slice(0, MAX_BATCH);
    if (rawList.length > MAX_BATCH) {
      batchNotes.push(`the file holds ${rawList.length} molecules; the first ${MAX_BATCH} were mapped`);
    }
    const allMolecules: MoleculeResult[] = [];
    slice.forEach((raw, idx) => {
      const prepared = prepare(raw);
      const label = raw.title || `${base}_${idx + 1}`;
      const named = { ...options, title: options.title ?? label };
      for (const m of prepared.molecules) {
        allMolecules.push(resultOf(m, raw.atoms, label, engine, named, named.choices?.[allMolecules.length], undefined, null));
      }
    });
    return { file: { name: filename, format: rawList[0].format, title: rawList[0].title || base, notes: batchNotes }, molecules: allMolecules };
  }
  const raw = rawList[0] ?? readStructure(text, filename);
  const { molecules, notes } = prepare(raw);
  const named = { ...options, title: options.title ?? (molecules.length === 1 ? raw.title : "") };
  const frames = options.trajectory ? readFrames(options.trajectory.text, options.trajectory.filename) : null;
  if (frames && frames.atoms !== raw.atoms.length)
    throw new Error(`${options.trajectory!.filename} has ${frames.atoms} atoms in a frame, ${filename || "the structure"} has ${raw.atoms.length}: the trajectory must hold the same atoms in the same order (gmx trjconv with the index group of what the structure file holds)`);
  return { file: { name: filename, format: raw.format, title: raw.title, notes }, molecules: molecules.map((m, i) => resultOf(m, raw.atoms, base, engine, named, named.choices?.[i], undefined, frames)) };
}

/** A published model by itself, as if its molecule had been handed in: without positions, so without files. */
export function analyzePublished(key: string, options: AnalyzeOptions = {}): Analysis {
  const engine = options.engine ?? createEngine(library());
  const molecule = engine.molecules.find((m) => keyOf(m) === key);
  if (!molecule) throw new Error(`there is no published model "${key}" in the library`);
  const numbers = molecule.chem.atoms.map((_, i) => i);
  const input: InputMolecule = { name: molecule.name, kind: "molecule", chem: molecule.chem, heavy: numbers, hydrogens: numbers.map(() => []), xyz: [], notes: [] };
  const atoms = molecule.chem.atoms.map((a, i) => ({ name: `${a.el}${i + 1}`, el: a.el, res: molecule.id, resId: 1, xyz: [0, 0, 0] as [number, number, number], q: 0 }));
  const result = resultOf(input, atoms, molecule.id, engine, options, options.choices?.[0], { molecule, map: numbers, sameHydrogens: true });
  return { file: { name: "", format: "library", title: molecule.name, notes: [] }, molecules: [result] };
}

export { formatOf };
