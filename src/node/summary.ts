/**
 * The short form of an analysis: what the command line prints and what the MCP server hands an assistant.
 * It is the same engine as the page, so all three say the same thing about a molecule.
 */
import type { Analysis, MoleculeResult } from "../lib/analyze";
import { beadName } from "../lib/writers";

export interface BeadSummary {
  name: string;
  type: string;
  atoms: string[];
  charge: number;
  /** how likely these atoms are to be one bead, over all mappings (1 for a published model) */
  mapping: number;
  /** the published beads the type was read off, the closest first */
  like: string[];
  /** the other types that fit, with their share */
  alsoFits: { type: string; share: number }[];
  /** the beads it is built from, when it is written as a virtual site */
  virtualSiteOf: string[] | null;
}

export interface MoleculeSummary {
  name: string;
  formula: string;
  kind: string;
  heavyAtoms: number;
  beads: BeadSummary[];
  origin: string;
  publishedModel: { id: string; name: string; cite: string; doi: string } | null;
  waysToCut: number;
  surfaceAtoms: number | null;
  surfaceBeads: number | null;
  rgAtoms: number | null;
  rgBeads: number | null;
  logP: MoleculeResult["logP"];
  /** bond lengths (nm) and angles (degrees) of the beads over an atomistic trajectory, when one was given */
  bonded: BondedSummary | null;
  notes: string[];
}

export interface BondedSummary {
  file: string;
  frames: number;
  /** K */
  temperature: number;
  terms: { kind: "bond" | "constraint" | "angle"; beads: string[]; model: number; mean: number; sd: number }[];
  notes: string[];
}

export interface Summary {
  file: { name: string; format: string; notes: string[] };
  molecules: MoleculeSummary[];
}

const round = (x: number | null, n: number) => (typeof x === "number" ? Number(x.toFixed(n)) : null);

export function summarize(analysis: Analysis): Summary {
  return {
    file: { name: analysis.file.name.split(/[\\/]/).pop() ?? "", format: analysis.file.format, notes: analysis.file.notes },
    molecules: analysis.molecules.map((m) => ({
      name: m.name,
      formula: m.formula,
      kind: m.kind,
      heavyAtoms: m.chem.atoms.length,
      beads: m.beads.map((bead, k) => ({
        name: beadName(bead, k, m.chem),
        type: bead.type,
        atoms: bead.atoms.map((a) => m.atomNames[a] || `${m.chem.atoms[a].el}${a + 1}`),
        charge: bead.charge,
        mapping: Number((m.detail[k]?.mappingProbability ?? 1).toFixed(3)),
        like: (m.detail[k]?.votes[0]?.evidence ?? []).slice(0, 3).map((e) => `${e.name || e.id} (${Math.round(100 * e.similarity)}%)`),
        alsoFits: (m.detail[k]?.votes ?? []).filter((v) => v.type !== bead.type && v.part >= 0.02).slice(0, 4).map((v) => ({ type: v.type, share: Number(v.part.toFixed(2)) })),
        virtualSiteOf: m.sites.find((s) => s.bead === k)?.from.map((i) => beadName(m.beads[i], i, m.chem)) ?? null,
      })),
      origin: m.origin,
      publishedModel: m.match ? { id: m.match.id, name: m.match.name, cite: m.match.cite, doi: m.match.doi } : null,
      waysToCut: m.covers,
      surfaceAtoms: round(m.sasaAA, 2),
      surfaceBeads: round(m.sasaCG, 2),
      rgAtoms: round(m.rgAA, 3),
      rgBeads: round(m.rgCG, 3),
      logP: m.logP,
      bonded: m.bonded
        ? {
            file: m.bonded.file.split(/[\\/]/).pop() ?? "",
            frames: m.bonded.frames,
            temperature: m.bonded.temperature,
            terms: m.bonded.terms.map((t) => ({ kind: t.kind, beads: t.beads.map((k) => beadName(m.beads[k], k, m.chem)), model: round(t.model, 3)!, mean: round(t.mean, t.kind === "angle" ? 1 : 3)!, sd: round(t.sd, t.kind === "angle" ? 1 : 3)! })),
            notes: m.bonded.notes,
          }
        : null,
      notes: m.notes,
    })),
  };
}

/** The bonds and angles over a trajectory as lines: what the atoms do, then what the model has. */
export function bondedLines(b: BondedSummary): string[] {
  const out = [`  bonds and angles over ${b.frames} frames of ${b.file} (${b.temperature} K): the atoms, mapped to beads, then the model`];
  const width = Math.max(...b.terms.map((t) => t.beads.join("-").length));
  for (const t of b.terms) {
    const [unit, n] = t.kind === "angle" ? ["deg", 1] : ["nm", 3];
    const model = t.kind === "angle" ? `${t.model.toFixed(1)} deg in the structure, no angle term in the model` : `${t.model.toFixed(3)} nm in the model`;
    out.push(`    ${t.kind.padEnd(10)} ${t.beads.join("-").padEnd(width)}  ${t.mean.toFixed(n)} +/- ${t.sd.toFixed(n)} ${unit};  ${model}`);
  }
  for (const note of b.notes) out.push(`    note: ${note}`);
  return out;
}

/** The summary as lines a person can read in a terminal. */
export function asText(summary: Summary): string {
  const out: string[] = [];
  for (const m of summary.molecules) {
    out.push(`${m.name}  ${m.formula}  ${m.heavyAtoms} heavy atoms  ${m.beads.length} beads  (${m.origin}${m.publishedModel ? `: ${m.publishedModel.id}` : ""})`);
    const width = Math.max(4, ...m.beads.map((b) => b.name.length));
    for (const b of m.beads) {
      const why = b.like.length ? `  like ${b.like[0]}` : "";
      const site = b.virtualSiteOf ? `  virtual site${b.virtualSiteOf.length ? ` of ${b.virtualSiteOf.join(" ")}` : ""}` : "";
      out.push(`  ${b.name.padEnd(width)}  ${b.type.padEnd(6)} ${b.atoms.join(" ") || "ring centre"}${b.charge ? `  charge ${b.charge > 0 ? "+" : ""}${b.charge}` : ""}${m.origin === "published" ? "" : `  ${Math.round(100 * b.mapping)}%${why}`}${site}`);
    }
    if (m.surfaceAtoms !== null) out.push(`  surface ${m.surfaceAtoms} nm2 (atoms) -> ${m.surfaceBeads} nm2 (beads);  Rg ${m.rgAtoms} nm -> ${m.rgBeads} nm`);
    const p = m.logP;
    const parts = [
      p.published !== null ? `simulated ${p.published.toFixed(2)}` : "",
      p.measured !== null ? `measured ${p.measured.toFixed(2)}` : "",
      p.trusted ? `from the beads ${p.value.toFixed(2)} +/- ${p.sd.toFixed(2)}` : `from the beads: not given (the fit covers ${p.covers.min.toFixed(1)} to ${p.covers.max.toFixed(1)} log P)`,
    ].filter(Boolean);
    out.push(`  log P: ${parts.join(";  ")}`);
    if (m.bonded) out.push(...bondedLines(m.bonded));
    for (const note of [...summary.file.notes, ...m.notes]) out.push(`  note: ${note}`);
  }
  return out.join("\n");
}
