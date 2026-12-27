/**
 * One call: the text of a structure file goes in, the Martini 3 model and the files to run it come out.
 * The page, the command line and the MCP server all use this, so they always say the same thing.
 */
import { autoMap, createEngine, type AutoMap, type Engine } from "./automap";
import type { Vote } from "./typing";
import { beadPositions, massOf, radiusOfGyration } from "./geometry";
import { atomRadius, beadRadius, DEFAULT_PROBE, sasa } from "./sasa";
import { library, SOURCES, type SourceKey } from "./library";
import fitted from "../data/logp.json";
import { estimateLogP, RT_LN10, type LogPModel } from "./logp";
import { formatOf, readStructure, type RawStructure } from "./formats/structure";
import { prepare, type InputMolecule, type Kind } from "./input";
import type { Chem } from "./perceive";
import { writeGro, writeItp, writeMap, writeNdx, type Bead, type WriteInput } from "./writers";

export interface Files {
  ndx: string;
  map: string;
  itp: string;
  gro: string;
}

export interface Evidence {
  /** the published molecule a vote leans on */
  id: string;
  name: string;
  src: SourceKey;
  /** how similar its bead is to this one, 0 to 1 */
  similarity: number;
}

export interface BeadDetail {
  /** probability that these atoms are one bead, over all mappings of the molecule */
  mappingProbability: number;
  /** the types that got votes, the strongest first */
  votes: { type: string; part: number; evidence: Evidence[] }[];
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
  /** the published molecule this one was recognised as, when there is one */
  match: { id: string; name: string; src: SourceKey; cite: string; doi: string; sameHydrogens: boolean } | null;
  coverProbability: number;
  /** how many ways the atoms could be cut into beads */
  covers: number;
  /** bead positions (Angstrom); empty when the file holds no positions */
  positions: [number, number, number][];
  /** heavy-atom positions (Angstrom) and the names of the atoms, for drawing */
  xyz: [number, number, number][];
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
  notes: string[];
}

export interface Analysis {
  file: { name: string; format: RawStructure["format"]; title: string; notes: string[] };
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

/** A name for the molecule that a person can read: the published name when it was recognised. */
function nameOf(m: InputMolecule, mapped: AutoMap, fallback: string): string {
  if (mapped.match?.sameHydrogens) return mapped.match.molecule.name || mapped.match.molecule.id;
  return m.name || fallback;
}

function filesOf(input: WriteInput, positions: [number, number, number][]): { files: Files; notes: string[] } {
  const itp = writeItp(input, positions);
  return {
    files: { ndx: writeNdx(input), map: writeMap(input), itp: itp.text, gro: writeGro(input, positions) },
    notes: itp.notes,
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
}

export function analyze(text: string, filename = "", options: AnalyzeOptions = {}): Analysis {
  const raw = readStructure(text, filename);
  const { molecules, notes } = prepare(raw);
  const engine = options.engine ?? createEngine(library());
  const base = (filename.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "") || raw.title || "molecule";
  const out: MoleculeResult[] = molecules.map((m) => {
    if (m.kind !== "molecule")
      return {
        name: m.name,
        kind: m.kind,
        formula: formulaOf(m.chem),
        chem: m.chem,
        beads: [],
        detail: [],
        origin: "predicted" as const,
        match: null,
        coverProbability: 0,
        covers: 0,
        positions: [],
        xyz: m.xyz,
        atomNames: m.heavy.map((i) => raw.atoms[i].name),
        rgAA: null,
        rgCG: null,
        sasaAA: null,
        sasaCG: null,
        sasaPublished: null,
        logP: { dG: 0, value: 0, sd: MODEL.loo.rmse / RT_LN10, unknown: [], trusted: false, covers: { min: MODEL.range.min / RT_LN10, max: MODEL.range.max / RT_LN10 }, publishedDG: null, published: null, measured: null, reference: null },
        files: null,
        notes: m.notes,
      };
    const mapped = autoMap(m.chem, engine, { predict: options.predict });
    const evidenceOf = (votes: Vote[]): BeadDetail["votes"] =>
      votes.slice(0, 6).map((v) => ({
        type: v.type,
        part: v.part,
        evidence: v.beads.slice(0, 4).map(([index, similarity]) => {
          const source = engine.molecules[engine.typed[index].molecule];
          return { id: source.id, name: source.name, src: source.src, similarity };
        }),
      }));
    const beads: Bead[] = mapped.beads.map((b) => ({ atoms: b.atoms, shared: b.shared, w0: b.w0, h0: b.h0, centreOf: b.centreOf, type: b.type, charge: b.charge }));
    const name = nameOf(m, mapped, base);
    const hydrogenXyz = raw.atoms.map((a) => a.xyz);
    const input: WriteInput = {
      name: (mapped.match?.sameHydrogens ? mapped.match.molecule.id : base).slice(0, 5).toUpperCase(),
      chem: m.chem,
      beads,
      hydrogens: m.hydrogens,
      atomNames: raw.atoms.map((a) => a.name),
      heavyNumbers: m.heavy.map((k) => k + 1),
      hydrogenNumbers: raw.atoms.map((_, k) => k + 1),
      xyz: m.xyz,
      hydrogenXyz,
    };
    const positions = m.xyz.length ? beadPositions(beads, m.xyz, m.hydrogens, hydrogenXyz) : [];
    const written = positions.length ? filesOf(input, positions) : null;
    const source = mapped.match?.sameHydrogens ? SOURCES[mapped.match.molecule.src] : null;
    const masses = m.chem.atoms.map((a) => massOf(a.el) + a.nH * massOf("H"));
    // the surface of the atoms (hydrogens included) and of the beads, both with the Martini water probe
    const all = m.heavy.flatMap((i, k) => [{ xyz: m.xyz[k], el: raw.atoms[i].el }, ...m.hydrogens[k].map((h) => ({ xyz: hydrogenXyz[h], el: "H" }))]);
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
    const published = mapped.match?.sameHydrogens ? mapped.match.molecule : null;
    const charges = beads.map((b) => b.charge);
    const guess = estimateLogP(beads.map((b) => b.type), charges, MODEL);
    return {
      name,
      kind: m.kind,
      formula: formulaOf(m.chem),
      chem: m.chem,
      beads,
      detail: mapped.beads.map((b) => ({ mappingProbability: b.mappingProbability, votes: evidenceOf(b.votes) })),
      origin: mapped.origin,
      match: mapped.match
        ? {
            id: mapped.match.molecule.id,
            name: mapped.match.molecule.name,
            src: mapped.match.molecule.src,
            cite: SOURCES[mapped.match.molecule.src].cite,
            doi: SOURCES[mapped.match.molecule.src].doi,
            sameHydrogens: mapped.match.sameHydrogens,
          }
        : null,
      coverProbability: mapped.coverProbability,
      covers: mapped.covers,
      positions,
      xyz: m.xyz,
      atomNames: m.heavy.map((i) => raw.atoms[i].name),
      sasaAA,
      sasaCG,
      sasaPublished: published?.sasaAA && published.sasaCG ? { aa: published.sasaAA, cg: published.sasaCG } : null,
      logP: {
        dG: guess.dG,
        value: guess.logP,
        sd: guess.logPsd,
        unknown: guess.unknown,
        trusted: guess.inDomain,
        covers: { min: MODEL.range.min / RT_LN10, max: MODEL.range.max / RT_LN10 },
        publishedDG: published?.dGcg ?? null,
        published: typeof published?.dGcg === "number" ? published.dGcg / RT_LN10 : null,
        measured: published?.logPexp ?? null,
        reference: published?.ref ?? null,
      },
      rgAA: m.xyz.length ? radiusOfGyration(m.xyz, masses) / 10 : null,
      rgCG: positions.length ? radiusOfGyration(positions.filter((_, k) => beads[k].atoms.length), positions.map((_, k) => (beads[k].atoms.length ? 1 : 0)).filter(Boolean)) / 10 : null,
      files: written?.files ?? null,
      notes: [...m.notes, ...(written?.notes ?? []), ...(source ? [`published model of ${mapped.match!.molecule.id}: ${source.cite}`] : [])],
    };
  });
  return { file: { name: filename, format: raw.format, title: raw.title, notes }, molecules: out };
}

export { formatOf };
