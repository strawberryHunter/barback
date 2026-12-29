/** Editorial atelier homepage: Instrument Serif display typography, dark obsidian 3D theater, open architectural layout. */
import { ArrowRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import { DropZone, NameBox } from "./DropZone";
import { Preview } from "./Preview";
import { Benchmark, Features } from "./Standing";
import { cx, FOCUS } from "./ui";

export interface ExampleFile {
  file: string;
  name: string;
  what: string;
}

export const EXAMPLES: ExampleFile[] = [
  { file: "ATP.pdb", name: "ATP", what: "charges and virtual sites" },
  { file: "cholesterol.sdf", name: "Cholesterol", what: "four fused rings and a tail, 9 beads" },
  { file: "caffeine.pdb", name: "Caffeine", what: "a published model" },
  { file: "ibuprofen.pdb", name: "Ibuprofen", what: "worked out here, 6 beads" },
  { file: "ENAPH.pdb", name: "1-ethylnaphthalene", what: "two fused rings" },
  { file: "aspirin.sdf", name: "Aspirin", what: "an SDF file from PubChem, 5 beads" },
];

const CLI_SNIPPET = `barback cg ibuprofen.pdb --out model/
barback backmap system.gro lipid.pdb lipid.map --out aa/`;

function CliCard() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CLI_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <section
      aria-label="Command line and MCP"
      className="flex h-full flex-col justify-between rounded-2xl bg-[#090c12] p-6 text-white ring-1 ring-black/15 dark:ring-white/10"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/45">CLI &amp; MCP</span>
          <button
            type="button"
            onClick={() => void copy()}
            aria-label="Copy commands"
            className={cx(
              "inline-flex h-7 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.06] px-2.5 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/15 hover:text-white",
              FOCUS,
            )}
          >
            {copied ? (
              <>
                <Check className="size-3 text-sky-400" />
                <span className="text-white">Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <h3 className="mt-4 font-display text-[26px] font-normal leading-tight text-white">Same engine, scripted</h3>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/55">
          Run identical mapping and checked backmapping in HPC pipelines or connect AI agents over MCP.
        </p>

        <pre className="mt-5 overflow-x-auto rounded-xl border border-white/10 bg-black/35 p-4 font-mono text-[12px] leading-[1.8]">
          <code>
            <span className="text-white/35">{"# Atoms to Martini 3\n"}</span>
            <span className="text-sky-400">{"barback cg"}</span>
            <span className="text-white/90">{" ibuprofen.pdb --out model/\n\n"}</span>
            <span className="text-white/35">{"# Beads to checked atoms\n"}</span>
            <span className="text-sky-400">{"barback backmap"}</span>
            <span className="text-white/90">{" sys.gro lip.pdb lip.map"}</span>
          </code>
        </pre>
      </div>

      <p className="mt-5 border-t border-white/10 pt-3.5 font-mono text-[11px] tracking-wide text-white/45">
        Node CLI (--json, exit codes 0 / 1 / 2) · 6 MCP tools
      </p>
    </section>
  );
}

const PROOF: { num: string; label: string }[] = [
  { num: "62.3%", label: "Exact published mapping on 154 unseen molecules (vs 36.4% Auto-MartiniM3)" },
  { num: "0.24%", label: "Median SASA deviation against gmx sasa across 90 molecules" },
  { num: "0 / 610", label: "Chiral centre inversions across backmapped test systems" },
  { num: "345", label: "Published Martini 3 models included — nothing leaves your machine" },
];

const WORKFLOW: { step: string; title: string; body: string }[] = [
  {
    step: "01",
    title: "Forward mapping (AA → CG)",
    body: "Drop PDB, GRO, SDF, or MOL2. Get Martini 3 bead types, virtual sites, geometry checks, and a runnable GROMACS folder.",
  },
  {
    step: "02",
    title: "Checked backmapping (CG → AA)",
    body: "Reconstruct all-atom coordinates from Martini .gro and .map files with chirality, bond-length, and ring-threading verification.",
  },
  {
    step: "03",
    title: "CLI & MCP automation",
    body: "Run identical engines in HPC batch scripts (--json, exit codes 0/1/2) or wire directly into AI workflows via 6 MCP tools.",
  },
];

export function Landing({
  onOpenFiles,
  onExample,
  onLookup,
  seed,
  onBack,
  onModels,
  onGuide,
  onBrowse,
  modelCount,
  busy,
  isHeld,
  error,
  dark,
}: {
  onOpenFiles: () => void;
  onExample: (file: string) => void;
  onLookup: (query: string) => void;
  seed: { text: string; n: number } | null;
  onBack: () => void;
  onModels: () => void;
  onGuide?: () => void;
  onBrowse: () => void;
  modelCount: number;
  busy: boolean;
  isHeld: boolean;
  error: string | null;
  dark: boolean;
}) {
  const [previewFile, setPreviewFile] = useState(EXAMPLES[0].file);
  const showcase = EXAMPLES.slice(0, 4);
  const activePreview = EXAMPLES.find((e) => e.file === previewFile) ?? EXAMPLES[0];

  return (
    <div className="mx-auto w-full max-w-[1160px] px-5">
      {/* 1. Asymmetric Editorial Hero */}
      <section className="pb-14 pt-10 sm:pb-16 sm:pt-14">
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,4.6fr)_minmax(0,7.4fr)] lg:gap-10">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              Martini 3 · Local-first · Open source
            </p>
            <h1 className="mt-3 font-display text-[48px] font-normal leading-[1.02] tracking-[-0.02em] text-ink sm:text-[62px]">
              Martini 3, <em className="italic">both ways.</em>
            </h1>
            <p className="mt-4 max-w-[420px] text-[15.5px] leading-relaxed text-muted">
              Map atomistic structures to Martini 3 beads or backmap coarse-grained systems to checked atoms. Runs locally in your browser.
            </p>

            {/* Unified Upload & SMILES Command Dock */}
            <div className="card mt-7 space-y-2.5 rounded-2xl border border-line bg-paper p-3">
              <DropZone
                size="dock"
                title="Drop a structure file"
                hint="PDB · GRO · ITP · SDF · MOL2 · XYZ"
                isHeld={isHeld}
                busy={busy}
                onChoose={onOpenFiles}
              />
              <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2 text-[13px] text-warn">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-muted">
              <button type="button" onClick={onBrowse} className={cx("inline-flex items-center gap-1 transition-colors hover:text-ink", FOCUS)}>
                Browse {modelCount ? modelCount : "345"} models <span className="font-mono text-[11px] opacity-70">⌘K</span>
              </button>
              <span aria-hidden="true" className="text-line">/</span>
              <button type="button" onClick={onBack} className={cx("inline-flex items-center gap-1 transition-colors hover:text-ink", FOCUS)}>
                Backmap CG → AA <ArrowRight className="size-3" />
              </button>
              {onGuide && (
                <>
                  <span aria-hidden="true" className="text-line">/</span>
                  <button type="button" onClick={onGuide} className={cx("transition-colors hover:text-ink", FOCUS)}>
                    Bead Types Guide
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <Preview
              file={activePreview.file}
              name={activePreview.name}
              dark={dark}
              busy={busy}
              examples={showcase}
              onSelectFile={setPreviewFile}
              onOpen={() => onExample(activePreview.file)}
            />
          </div>
        </div>
      </section>

      {/* 2. Architectural Proof Strip */}
      <section aria-label="Validation highlights" className="border-y border-line py-8">
        <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line">
          {PROOF.map((item, idx) => (
            <div key={item.num} className={cx(idx > 0 && "lg:pl-7", idx < PROOF.length - 1 && "lg:pr-7")}>
              <dd className="nums font-display text-[38px] font-normal leading-none tracking-[-0.02em] text-ink sm:text-[46px]">
                {idx === PROOF.length - 1 && modelCount ? modelCount.toLocaleString("en-US") : item.num}
              </dd>
              <dt className="mt-2.5 max-w-[230px] text-[12.5px] leading-snug text-muted">{item.label}</dt>
            </div>
          ))}
        </dl>
      </section>

      {/* 3. Open Editorial Workflow Strip */}
      <section aria-label="How Barback works" className="border-b border-line py-12">
        <div className="grid gap-8 md:grid-cols-3 md:gap-10">
          {WORKFLOW.map((item) => (
            <div key={item.step}>
              <span className="font-mono text-[12px] text-muted">{item.step}</span>
              <h2 className="mt-2 font-display text-[26px] font-normal leading-tight text-ink">{item.title}</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Benchmark & Dark Studio CLI Split */}
      <section aria-labelledby="benchmark-heading" className="border-b border-line py-12">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="benchmark-heading" className="font-display text-[34px] font-normal leading-tight tracking-[-0.015em] text-ink sm:text-[38px]">
            Benchmarks &amp; automation
          </h2>
          <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
            Full validation <ArrowRight className="size-3.5" />
          </button>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Benchmark compact />
          <CliCard />
        </div>
      </section>

      {/* 5. Open Editorial Comparison Matrix */}
      <section aria-label="Tool comparison" className="py-12">
        <Features />
      </section>
    </div>
  );
}
