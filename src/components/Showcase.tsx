/** Full-bleed obsidian interactive pipeline band showing authentic Barback topology, backmapping checks, and CLI/MCP output. */
import { ArrowRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import account from "../data/provenance.json";
import type { Provenance } from "../lib/provenance";
import { cx, FOCUS } from "./ui";

const ACCOUNT = account as Provenance;

const IBUPROFEN_ITP = `; Martini 3 model written by Barback (ibuprofen.pdb)
[ moleculetype ]
; molname    nrexcl
  IBUPR      1

[ atoms ]
; nr type resnr residue atom cgnr charge mass
   1  SC2    1   IBUPR C1      1    0.0
   2  TC4    1   IBUPR R2      2    0.0    40.5
   3  TC5    1   IBUPR R3      3    0.0    40.5
   4  SC4    1   IBUPR R4      4    0.0    40.5
   5  TC5    1   IBUPR R5      5    0.0    40.5
   6  SP2    1   IBUPR O6      6    0.0

[ bonds ]
; i    j  funct length  force
   1    2   1   0.251 17000 ; mapped
   4    6   1   0.291 17000 ; mapped

[ constraints ]
; i    j  funct length
   2    3   1   0.317 ; mapped
   2    5   1   0.325 ; mapped
   3    4   1   0.382 ; mapped
   4    5   1   0.357 ; mapped
   2    4   1   0.593 ; ring 1, mapped`;

const CLI_SNIPPET = `# Atoms to Martini 3 (writes .itp, .gro, .ndx, .map, .pdf)
barback cg ibuprofen.pdb --out model/

# Beads back to checked atoms
barback backmap system.gro lipid.pdb lipid.map --out aa/

# Start the local MCP server (stdio)
barback mcp`;

const MCP_TOOLS = [
  { name: "map_to_martini", what: "Map structure to beads & types" },
  { name: "write_martini_files", what: "Return .ndx, .map, .itp, .gro" },
  { name: "check_backmap_files", what: "Pre-flight CG/AA file validation" },
  { name: "backmap_to_atoms", what: "Place atoms & run geometry checks" },
  { name: "find_published_model", what: "Search 345 published models" },
  { name: "explain_bead_type", what: "Decode any Martini 3 bead type" },
];

type TabKey = "cg" | "back" | "cli";

export function Showcase({
  onExample,
  onBack,
}: {
  onExample: (file: string) => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<TabKey>("cg");
  const [copied, setCopied] = useState(false);

  const { back, backward } = ACCOUNT.checks;
  const gmxMajor = gromacsRuns.gmxVersion.split("-")[0];
  const allConverged = gromacsRuns.runs.filter((r) => r.emConverged && r.mdFinished).length;
  const totalLincs = gromacsRuns.runs.reduce((t, r) => t + r.lincsWarnings, 0);

  const copyPayload = tab === "cg" ? IBUPROFEN_ITP : tab === "cli" ? CLI_SNIPPET : JSON.stringify(
    {
      molecules: back.molecules,
      stereocentres: { kept: back.centres - back.flipped, total: back.centres },
      rigid_torsions: { kept: back.doubles - back.turned, total: back.doubles },
      ring_threadings: back.threaded,
      ...(backward ? { mean_heavy_rmsd_nm: { barback: backward.ours.off, backward: backward.theirs.off } } : {}),
      box_support: "rectangular + triclinic",
      auto_repair: "up to 4 reseed passes",
    },
    null,
    2,
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      console.warn("Barback could not copy output:", e);
    }
  };

  const steps: {
    key: TabKey;
    tag: string;
    title: string;
    body: string;
    actionLabel: string;
    onAction: () => void;
  }[] = [
    {
      key: "cg",
      tag: "AA → CG",
      title: "Map atoms to Martini 3 beads",
      body: "Drop PDB, GRO, SDF, MOL2, or XYZ (single or batch up to 50). Writes bead types, virtual sites, a runnable GROMACS folder, and martinize2/insane integration snippets.",
      actionLabel: "Inspect Ibuprofen",
      onAction: () => onExample("ibuprofen.pdb"),
    },
    {
      key: "back",
      tag: "CG → AA",
      title: "Backmap beads to checked atoms",
      body: "Reconstruct atomistic coordinates for any molecule from one reference structure. Supports triclinic boxes and runs automatic ring-threading repair passes.",
      actionLabel: "Open Backmapper",
      onAction: onBack,
    },
    {
      key: "cli",
      tag: "CLI · MCP",
      title: "Scriptable batches and AI tools",
      body: "Run the exact same local engine in pipelines with --json and exit codes 0 / 1 / 2, or expose all 6 tools directly to an assistant over stdio MCP.",
      actionLabel: "Copy commands",
      onAction: () => void copy(),
    },
  ];

  const fileLabel = tab === "cg" ? "ibuprofen_cg.itp" : tab === "back" ? "backmap_checks.json" : "terminal · mcp";

  return (
    <section aria-labelledby="pipeline-heading" className="obsidian-band border-y border-white/10">
      <div className="mx-auto max-w-[1240px] px-5 py-16 sm:py-20">
        <div className="max-w-[42rem]">
          <h2 id="pipeline-heading" className="font-display text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] text-[#f2f5f7] sm:text-[42px]">
            One engine from atoms to Martini 3—and back.
          </h2>
          <p className="mt-3 max-w-[56ch] text-[16px] leading-[1.6] text-[#b4c2cf]">
            Every file shown below is generated directly by Barback&apos;s local engine. Switch steps to inspect the topology, geometry checks, and automation interface.
          </p>
        </div>

        <div className="mt-10 grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
          {/* Flat hairline step selector (zero nested boxes) */}
          <div role="tablist" aria-label="Pipeline stages" className="divide-y divide-white/10 border-y border-white/10">
            {steps.map((step) => {
              const active = tab === step.key;
              return (
                <div key={step.key} className={cx("transition-colors", active ? "bg-white/[0.04]" : "hover:bg-white/[0.02]")}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setTab(step.key);
                      setCopied(false);
                    }}
                    className={cx("block w-full px-4 py-5 text-left", FOCUS)}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className={cx("font-mono text-[12px] font-medium tracking-[0.02em]", active ? "text-[#2dd4a7]" : "text-[#9eaab6]")}>
                        {step.tag}
                      </span>
                      {active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#2dd4a7]" aria-hidden="true" />
                      )}
                    </div>
                    <h3 className={cx("mt-2 font-display text-[19px] font-semibold leading-snug tracking-[-0.015em]", active ? "text-[#f2f5f7]" : "text-[#c4d0db]")}>
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-[14px] leading-[1.6] text-[#9eaab6]">{step.body}</p>
                  </button>
                  {active && (
                    <div className="px-4 pb-5">
                      <button
                        type="button"
                        onClick={step.onAction}
                        className={cx("inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2dd4a7] transition-colors hover:text-[#6ee7b7]", FOCUS)}
                      >
                        {step.actionLabel} <ArrowRight className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unified dark output inspector (single outer border, internal hairlines only) */}
          <div className="studio-card overflow-hidden rounded-xl border border-white/10 shadow-[0_24px_56px_-18px_rgba(0,0,0,0.65)]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#101824] px-5 py-2.5">
              <span className="font-mono text-[12px] text-[#c4d0db]">{fileLabel}</span>
              <button
                type="button"
                onClick={() => void copy()}
                aria-label={`Copy ${fileLabel}`}
                className={cx("inline-flex h-7 items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.06] px-2.5 text-[12px] font-medium text-[#e5ebf0] transition-colors hover:bg-white/[0.12]", FOCUS)}
              >
                {copied ? (
                  <>
                    <Check className="size-3 text-[#2dd4a7]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {tab === "cg" ? (
              <div>
                <pre className="overflow-x-auto px-5 py-4 font-mono text-[12.5px] leading-[1.68] text-[#d7e0e8]">
                  <code>
                    {IBUPROFEN_ITP.split("\n").map((line, i) => {
                      if (line.startsWith("[")) {
                        return (
                          <span key={i} className="block font-medium text-[#2dd4a7]">
                            {line}
                          </span>
                        );
                      }
                      if (line.trimStart().startsWith(";")) {
                        return (
                          <span key={i} className="block text-[#8d9baa]">
                            {line}
                          </span>
                        );
                      }
                      return (
                        <span key={i} className="block">
                          {line || "\u00a0"}
                        </span>
                      );
                    })}
                  </code>
                </pre>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 bg-[#0b1017] px-5 py-3 font-mono text-[12px] text-[#b4c2cf]">
                  <span className="text-[#2dd4a7]">GROMACS {gmxMajor}</span>
                  <span className="nums">{allConverged}/{gromacsRuns.runs.length} molecules EM converged</span>
                  <span className="nums">{gromacsRuns.mdPs} ps MD ({gromacsRuns.dtFs} fs)</span>
                  <span className="nums">{totalLincs} LINCS warnings</span>
                </div>
              </div>
            ) : tab === "back" ? (
              <div>
                <div className="grid gap-px bg-white/10 sm:grid-cols-2">
                  <div className="bg-[#0d131c] px-5 py-5">
                    <p className="text-[12px] text-[#9eaab6]">Stereocentres preserved</p>
                    <p className="nums mt-1.5 font-display text-[32px] font-semibold leading-none tracking-[-0.03em] text-[#f2f5f7]">
                      {back.centres - back.flipped} <span className="text-[18px] font-normal text-[#9eaab6]">/ {back.centres}</span>
                    </p>
                    <p className="mt-2 text-[12.5px] text-[#b4c2cf]">
                      {back.molecules} test molecules; 0 inversions across 80 sampled shapes.
                    </p>
                  </div>
                  <div className="bg-[#0d131c] px-5 py-5">
                    <p className="text-[12px] text-[#9eaab6]">Rigid torsions &amp; ring threading</p>
                    <p className="nums mt-1.5 font-display text-[32px] font-semibold leading-none tracking-[-0.03em] text-[#f2f5f7]">
                      {back.doubles - back.turned} <span className="text-[18px] font-normal text-[#9eaab6]">/ {back.doubles}</span>
                    </p>
                    <p className="mt-2 text-[12.5px] text-[#b4c2cf]">
                      {back.threaded} ring threadings; up to 4 automatic reseed passes.
                    </p>
                  </div>
                </div>
                {backward && (
                  <div className="grid gap-px border-t border-white/10 bg-white/10 sm:grid-cols-2">
                    <div className="bg-[#0b1017] px-5 py-4">
                      <p className="text-[12px] text-[#9eaab6]">Mean heavy-atom RMSD</p>
                      <p className="nums mt-1 font-mono text-[15px] text-[#2dd4a7]">
                        {backward.ours.off.toFixed(3)} nm <span className="text-[#9eaab6]">vs {backward.theirs.off.toFixed(3)} nm ({backward.tool})</span>
                      </p>
                    </div>
                    <div className="bg-[#0b1017] px-5 py-4">
                      <p className="text-[12px] text-[#9eaab6]">Box &amp; format support</p>
                      <p className="mt-1 font-mono text-[13px] text-[#d7e0e8]">Rectangular + triclinic .gro / CRYST1</p>
                    </div>
                  </div>
                )}
                <div className="border-t border-white/10 px-5 py-3.5 text-[12.5px] leading-relaxed text-[#9eaab6]">
                  Honest note: {backward?.tool ?? "Backward"} achieves tighter worst-case bond lengths ({backward ? `${backward.theirs.bond.toFixed(3)} vs ${backward.ours.bond.toFixed(3)} nm` : "after relaxation"}) because it runs an OpenFF force-field minimization afterward.
                </div>
              </div>
            ) : (
              <div>
                <pre className="overflow-x-auto px-5 py-4 font-mono text-[13px] leading-[1.75] text-[#e5ebf0]">
                  <code>
                    <span className="block text-[#8d9baa]">{"# Atoms to Martini 3 (writes .itp, .gro, .ndx, .map, .pdf)"}</span>
                    <span className="block">
                      <span className="text-[#2dd4a7]">barback cg</span> ibuprofen.pdb --out model/
                    </span>
                    <span className="block pt-2 text-[#8d9baa]">{"# Beads back to checked atoms"}</span>
                    <span className="block">
                      <span className="text-[#2dd4a7]">barback backmap</span> system.gro lipid.pdb lipid.map --out aa/
                    </span>
                    <span className="block pt-2 text-[#8d9baa]">{"# Start the local MCP server (stdio)"}</span>
                    <span className="block">
                      <span className="text-[#2dd4a7]">barback mcp</span>
                    </span>
                  </code>
                </pre>
                <div className="grid gap-x-6 gap-y-2 border-t border-white/10 bg-[#0b1017] px-5 py-4 sm:grid-cols-2">
                  {MCP_TOOLS.map((tool) => (
                    <div key={tool.name} className="min-w-0">
                      <p className="truncate font-mono text-[12px] text-[#2dd4a7]">{tool.name}</p>
                      <p className="truncate text-[12px] text-[#9eaab6]">{tool.what}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-white/10 px-5 py-3 font-mono text-[12px] text-[#b4c2cf]">
                  <span>--json</span>
                  <span>exit codes 0 / 1 / 2</span>
                  <span>6 MCP tools</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
