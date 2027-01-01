/** What Barback hands over: a topology, the checks of the way back, and the command line, in one window. */
import { ArrowRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import account from "../data/provenance.json";
import { publishedModels, type Provenance } from "../lib/provenance";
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

/** The lines of the topology that a phone shows: the atoms say what it is, and Copy takes all of it. */
const PHONE_LINES = ["[ atoms ]", "[ bonds ]"].map((name) => IBUPROFEN_ITP.split("\n").indexOf(name));
const offPhone = (line: number) => line < PHONE_LINES[0] || line >= PHONE_LINES[1];

const MCP_TOOLS = [
  { name: "map_to_martini", what: "Map structure to beads & types" },
  { name: "write_martini_files", what: "Return .ndx, .map, .itp, .gro" },
  { name: "check_backmap_files", what: "Pre-flight CG/AA file validation" },
  { name: "backmap_to_atoms", what: "Place atoms & run geometry checks" },
  { name: "find_published_model", what: `Search ${publishedModels((account as Provenance).data)} published models` },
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
    title: string;
    body: string;
    actionLabel: string;
    onAction: () => void;
  }[] = [
    {
      key: "cg",
      title: "Map atoms to Martini 3 beads",
      body: "Drop PDB, GRO, SDF, MOL2, or XYZ (single or batch up to 50). Writes bead types, virtual sites, a runnable GROMACS folder, and martinize2/insane integration snippets.",
      actionLabel: "Inspect Ibuprofen",
      onAction: () => onExample("ibuprofen.pdb"),
    },
    {
      key: "back",
      title: "Backmap beads to checked atoms",
      body: "Reconstruct atomistic coordinates for any molecule from one reference structure. Supports triclinic boxes and runs automatic ring-threading repair passes.",
      actionLabel: "Open Backmapper",
      onAction: onBack,
    },
    {
      key: "cli",
      title: "Scriptable batches and AI tools",
      body: "Run the exact same local engine in pipelines with --json and exit codes 0 / 1 / 2, or expose all 6 tools directly to an assistant over stdio MCP.",
      actionLabel: "Copy commands",
      onAction: () => void copy(),
    },
  ];

  const fileLabel = tab === "cg" ? "ibuprofen_cg.itp" : tab === "back" ? "backmap_checks.json" : "terminal";

  return (
    <section aria-labelledby="pipeline-heading" className="glide bg-canvas">
      <div className="mx-auto max-w-[1320px] px-4 sm:px-5 py-10 sm:py-16">
        <div className="max-w-[42rem]">
          <h2 id="pipeline-heading" className="font-display text-[28px] leading-tight text-ink sm:text-[36px]">
            What you get
          </h2>
          <p className="mt-3 max-w-[56ch] text-[16px] leading-[1.6] text-muted">
            Real output of the engine in this page, shortened to fit. The command line and the MCP server use the same one.
          </p>
        </div>

        <div className="mt-6 grid gap-5 sm:mt-10 sm:gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
          {/* Flat hairline step selector (zero nested boxes) */}
          <div role="tablist" aria-label="Pipeline stages" className="divide-y divide-line self-start border-y border-line lg:flex lg:h-full lg:flex-col">
            {steps.map((step) => {
              const active = tab === step.key;
              return (
                <div key={step.key} className={cx("transition-colors lg:flex lg:flex-1 lg:flex-col lg:justify-center", active ? "bg-side" : "hover:bg-side/60")}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setTab(step.key);
                      setCopied(false);
                    }}
                    className={cx("block w-full px-4 py-3 text-left sm:py-5", FOCUS)}
                  >
                    <h3 className="text-[18px] font-semibold leading-snug sm:text-[20px] text-ink">
                      {step.title}
                    </h3>
                    <p className={cx("mt-1.5 text-[16px] leading-[1.6] text-muted", !active && "max-sm:hidden")}>{step.body}</p>
                  </button>
                  {active && (
                    <div className="px-4 pb-3.5 sm:pb-5">
                      <button
                        type="button"
                        onClick={step.onAction}
                        className={cx("inline-flex items-center gap-1.5 text-[16px] font-medium text-accent transition-colors hover:text-ink", FOCUS)}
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
          <div className="overflow-hidden border border-line bg-paper">
            <div className="flex items-center justify-between gap-3 border-b border-line bg-side px-5 py-2.5">
              <span className="font-mono text-[16px] text-ink">{fileLabel}</span>
              <button
                type="button"
                onClick={() => void copy()}
                aria-label={`Copy ${fileLabel}`}
                className={cx("inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-raised px-2.5 text-[16px] font-medium text-ink transition-colors hover:bg-line", FOCUS)}
              >
                {copied ? (
                  <>
                    <Check className="size-3 text-accent" />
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
                <pre className="overflow-x-auto px-5 py-4 font-mono text-[16px] leading-[1.6] text-ink">
                  <code>
                    {IBUPROFEN_ITP.split("\n").map((line, i) => {
                      if (line.startsWith("[")) {
                        return (
                          <span key={i} className={cx("block font-medium text-accent", offPhone(i) && "max-sm:hidden")}>
                            {line}
                          </span>
                        );
                      }
                      if (line.trimStart().startsWith(";")) {
                        return (
                          <span key={i} className={cx("block text-muted", offPhone(i) && "max-sm:hidden")}>
                            {line}
                          </span>
                        );
                      }
                      return (
                        <span key={i} className={cx("block", offPhone(i) && "max-sm:hidden")}>
                          {line || "\u00a0"}
                        </span>
                      );
                    })}
                    <span className="block text-muted sm:hidden">; Copy takes the bonds too</span>
                  </code>
                </pre>
                <div className="hidden flex-wrap items-center gap-x-5 gap-y-2 border-t border-line bg-side px-5 py-3 font-mono sm:flex text-[16px] text-muted">
                  <span className="text-accent">GROMACS {gmxMajor}</span>
                  <span className="nums">{allConverged}/{gromacsRuns.runs.length} molecules EM converged</span>
                  <span className="nums">{gromacsRuns.mdPs} ps MD ({gromacsRuns.dtFs} fs)</span>
                  <span className="nums">{totalLincs} LINCS warnings</span>
                </div>
              </div>
            ) : tab === "back" ? (
              <div>
                <div className="grid gap-px bg-line sm:grid-cols-2">
                  <div className="bg-canvas px-5 py-5">
                    <p className="text-[16px] text-muted">Stereocentres preserved</p>
                    <p className="nums mt-1.5 font-display text-[36px] leading-none text-ink">
                      {back.centres - back.flipped} <span className="text-[18px] font-normal text-muted">/ {back.centres}</span>
                    </p>
                    <p className="mt-2 text-[16px] text-muted">
                      {back.molecules} test molecules; 0 inversions across 80 sampled shapes.
                    </p>
                  </div>
                  <div className="bg-canvas px-5 py-5">
                    <p className="text-[16px] text-muted">Rigid torsions &amp; ring threading</p>
                    <p className="nums mt-1.5 font-display text-[36px] leading-none text-ink">
                      {back.doubles - back.turned} <span className="text-[18px] font-normal text-muted">/ {back.doubles}</span>
                    </p>
                    <p className="mt-2 text-[16px] text-muted">
                      {back.threaded} ring threadings; up to 4 automatic reseed passes.
                    </p>
                  </div>
                </div>
                {backward && (
                  <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2">
                    <div className="bg-side px-5 py-4">
                      <p className="text-[16px] text-muted">Mean heavy-atom RMSD</p>
                      <p className="nums mt-1 font-mono text-[17px] text-accent">
                        {backward.ours.off.toFixed(3)} nm <span className="text-muted">vs {backward.theirs.off.toFixed(3)} nm ({backward.tool})</span>
                      </p>
                    </div>
                    <div className="bg-side px-5 py-4">
                      <p className="text-[16px] text-muted">Box &amp; format support</p>
                      <p className="mt-1 font-mono text-[16px] text-ink">Rectangular + triclinic .gro / CRYST1</p>
                    </div>
                  </div>
                )}
                <div className="border-t border-line px-5 py-3.5 text-[16px] leading-relaxed text-muted">
                  Honest note: {backward?.tool ?? "Backward"} achieves tighter worst-case bond lengths ({backward ? `${backward.theirs.bond.toFixed(3)} vs ${backward.ours.bond.toFixed(3)} nm` : "after relaxation"}) because it runs an OpenFF force-field minimization afterward.
                </div>
              </div>
            ) : (
              <div>
                <pre className="overflow-x-auto px-5 py-4 font-mono text-[16px] leading-[1.75] text-ink">
                  <code>
                    <span className="block text-muted">{"# Atoms to Martini 3 (writes .itp, .gro, .ndx, .map, .pdf)"}</span>
                    <span className="block">
                      <span className="text-accent">barback cg</span> ibuprofen.pdb --out model/
                    </span>
                    <span className="block pt-2 text-muted">{"# Beads back to checked atoms"}</span>
                    <span className="block">
                      <span className="text-accent">barback backmap</span> system.gro lipid.pdb lipid.map --out aa/
                    </span>
                    <span className="block pt-2 text-muted">{"# Start the local MCP server (stdio)"}</span>
                    <span className="block">
                      <span className="text-accent">barback mcp</span>
                    </span>
                  </code>
                </pre>
                <div className="grid gap-x-6 gap-y-2 border-t border-line bg-side px-5 py-4 sm:grid-cols-2">
                  {MCP_TOOLS.map((tool) => (
                    <div key={tool.name} className="min-w-0">
                      <p className="truncate font-mono text-[16px] text-accent">{tool.name}</p>
                      <p className="truncate text-[16px] text-muted">{tool.what}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line px-5 py-3 font-mono text-[16px] text-muted">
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
