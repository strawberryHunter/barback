/** Alternating Light + Dark homepage: archival stone hero, proof strip, obsidian interactive showcase, benchmarks, comparison matrix, and closing action band. */
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import { DropZone, NameBox } from "./DropZone";
import { Preview } from "./Preview";
import { Showcase } from "./Showcase";
import { BackBenchmark, Benchmark, Features, PROOF } from "./Standing";
import { Button, cx, FOCUS } from "./ui";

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

const QUICK_TRY = [
  { file: "ATP.pdb", name: "ATP" },
  { file: "cholesterol.sdf", name: "Cholesterol" },
  { file: "caffeine.pdb", name: "Caffeine" },
  { file: "ibuprofen.pdb", name: "Ibuprofen" },
  { file: "aspirin.sdf", name: "Aspirin" },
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
  const gmxVersion = gromacsRuns.gmxVersion.split("-")[0];

  return (
    <div className="w-full">
      {/* Band 1: Archival Stone Hero */}
      <section className="relative overflow-hidden bg-canvas">
        <div className="mx-auto max-w-[1240px] px-5 pb-14 pt-10 sm:pb-16 sm:pt-14">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5.2fr)_minmax(0,6.8fr)] lg:gap-12">
            <div className="min-w-0">
              <h1 className="font-display text-[44px] font-semibold leading-[1.0] tracking-[-0.038em] text-ink sm:text-[64px]">
                Martini 3, <span className="block text-accent">both ways.</span>
              </h1>
              <p className="mt-4 max-w-[44ch] text-[16px] leading-[1.6] text-muted sm:text-[17px]">
                Map atomistic structures to Martini 3 beads or backmap coarse-grained systems to checked atoms. Runs locally in your browser, CLI, and MCP.
              </p>

              {/* Unified Upload & SMILES Command Dock (single border, zero nested cards) */}
              <div className="mt-6 divide-y divide-line overflow-hidden rounded-xl border border-ink/15 bg-paper shadow-[0_12px_32px_-12px_rgba(12,18,20,0.1)] dark:border-line">
                <DropZone
                  size="dock"
                  title="Drop a structure file"
                  hint="PDB, GRO, ITP, SDF, MOL2, XYZ"
                  isHeld={isHeld}
                  busy={busy}
                  onChoose={onOpenFiles}
                />
                <NameBox size="large" embedded busy={busy} onLookup={onLookup} seed={seed} />
              </div>

              {error && (
                <p role="alert" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2 text-[14px] text-warn">
                  {error}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-medium text-muted">Try:</span>
                {QUICK_TRY.map((ex) => (
                  <button
                    key={ex.file}
                    type="button"
                    disabled={busy}
                    onClick={() => onExample(ex.file)}
                    className={cx(
                      "rounded-md border border-line bg-paper px-2.5 py-1 text-[13px] font-medium text-ink transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-50",
                      FOCUS,
                    )}
                  >
                    {ex.name}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
                <button type="button" onClick={onBrowse} className={cx("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap transition-colors hover:text-ink", FOCUS)}>
                  <span>Browse {modelCount ? `${modelCount} models` : "the models"}</span>
                  <kbd className="rounded border border-line bg-side px-1.5 py-0.5 font-mono text-[12px] leading-none text-muted">⌘K</kbd>
                </button>
                <button type="button" onClick={onBack} className={cx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap transition-colors hover:text-ink", FOCUS)}>
                  Backmap CG → AA <ArrowRight className="size-3" />
                </button>
                {onGuide && (
                  <button type="button" onClick={onGuide} className={cx("shrink-0 whitespace-nowrap transition-colors hover:text-ink", FOCUS)}>
                    Type guide
                  </button>
                )}
              </div>
            </div>

            <div className="relative min-w-0">
              <div aria-hidden="true" className="hero-ambient pointer-events-none absolute -inset-6 -z-0 rounded-full" />
              <div className="relative z-10">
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
          </div>
        </div>
      </section>

      {/* Band 2: Pure Paper Architectural Proof Strip */}
      <section aria-label="Validation highlights" className="border-y border-line bg-paper">
        <div className="mx-auto max-w-[1240px] px-5 py-9">
          <dl className="grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line">
            {PROOF.map((item, idx) => (
              <div key={item.label} className={cx("flex flex-col-reverse justify-end", idx > 0 && "lg:pl-7", idx < PROOF.length - 1 && "lg:pr-7")}>
                <dt className="mt-2 text-[13.5px] leading-[1.5] text-muted">{item.label}</dt>
                <dd className={cx("nums font-display text-[36px] font-semibold leading-none tracking-[-0.035em] sm:text-[42px]", idx === 0 ? "text-accent" : "text-ink")}>
                  {item.num}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Band 3: Full-Bleed Obsidian Dark Interactive Showcase */}
      <Showcase onExample={onExample} onBack={onBack} />

      {/* Band 4: Archival Stone Benchmarks & GROMACS Verification Strip */}
      <section aria-labelledby="benchmark-heading" className="border-b border-line bg-canvas">
        <div className="mx-auto max-w-[1240px] px-5 py-16">
          <div className="mb-7 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="benchmark-heading" className="font-display text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[38px]">
              Measured on unseen molecules
            </h2>
            <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1 text-[14px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
              Full validation <ArrowRight className="size-3.5" />
            </button>
          </div>

          <div className="space-y-5">
            <Benchmark compact />
            <BackBenchmark />
          </div>

          {/* GROMACS 2024.5 Verified Strip */}
          <div className="mt-5 overflow-hidden rounded-xl border border-line bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-side/50 px-5 py-3">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <CheckCircle2 className="size-4 text-accent" aria-hidden="true" />
                <span>Verified in GROMACS {gmxVersion}</span>
              </div>
              <button type="button" onClick={onModels} className={cx("font-mono text-[12px] text-muted transition-colors hover:text-accent", FOCUS)}>
                EM + {gromacsRuns.mdPs} ps MD ({gromacsRuns.dtFs} fs) →
              </button>
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
              {gromacsRuns.runs.map((run) => (
                <div key={run.molecule} className="px-4 py-3.5">
                  <p className="text-[14px] font-semibold text-ink">{run.molecule}</p>
                  <p className="nums mt-1 font-mono text-[12px] text-muted">
                    {run.beads} beads · {run.water} W
                  </p>
                  <p className="nums mt-1 text-[12px] font-medium text-accent">
                    EM ok · {run.lincsWarnings} LINCS
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Band 5: Comparison Matrix & Closing Obsidian Action Banner */}
      <section aria-label="Tool comparison and quick start" className="bg-paper">
        <div className="mx-auto max-w-[1240px] px-5 py-16">
          <Features />

          <div className="obsidian-band mt-14 flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-white/10 px-7 py-9 sm:px-10 sm:py-11">
            <div className="max-w-[34rem]">
              <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[#f2f5f7] sm:text-[32px]">
                Drop a molecule and run Martini 3 locally.
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-[#b4c2cf]">
                Everything stays in your browser—zero install, MIT licensed, and ready for GROMACS.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="accent" size="md" onClick={onOpenFiles}>
                Open a structure file
              </Button>
              <button
                type="button"
                onClick={() => onExample("ATP.pdb")}
                className={cx("inline-flex h-9 items-center rounded-md border border-white/20 bg-white/[0.06] px-3.5 text-[14px] font-medium text-[#f2f5f7] transition-colors hover:bg-white/[0.12]", FOCUS)}
              >
                Try ATP
              </button>
              <button
                type="button"
                onClick={onBack}
                className={cx("inline-flex h-9 items-center gap-1 rounded-md px-2.5 text-[14px] font-medium text-[#2dd4a7] transition-colors hover:text-[#6ee7b7]", FOCUS)}
              >
                Backmap CG → AA <ArrowRight className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
