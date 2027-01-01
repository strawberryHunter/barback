/** The first screen: what goes in on the left, a worked example as a figure on the right, and the measured results below. */
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import { EXAMPLES } from "../lib/menu";
import { DropZone, NameBox } from "./DropZone";
import { Preview } from "./Preview";
import { Showcase } from "./Showcase";
import { BackBenchmark, Benchmark, Features, PROOF } from "./Standing";
import { cx, FOCUS, PhoneFold } from "./ui";

export function Landing({
  onOpenFiles,
  onExample,
  onLookup,
  seed,
  onBack,
  onModels,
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
  onBrowse: () => void;
  modelCount: number;
  busy: boolean;
  isHeld: boolean;
  error: string | null;
  dark: boolean;
}) {
  const [previewFile, setPreviewFile] = useState(EXAMPLES[0].file);
  const activePreview = EXAMPLES.find((e) => e.file === previewFile) ?? EXAMPLES[0];
  const gmxVersion = gromacsRuns.gmxVersion.split("-")[0];

  return (
    <div className="w-full">
      <section className="border-b border-line bg-canvas">
        <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-5 sm:py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
          <div>
            <h1 className="font-display text-[34px] leading-[1.1] text-ink sm:text-[46px] xl:text-[54px]">Atoms to Martini 3 beads, and back.</h1>
            <p className="mt-3 max-w-[52ch] text-[17px] leading-[1.55] text-muted sm:mt-4 sm:text-[18px]">
              Get bead types, bonded terms and a GROMACS folder for your molecule, or put atoms back on a bead system. It all runs in your browser.
            </p>

            <div className="mt-5 border border-line bg-paper p-3 sm:mt-7 sm:p-4">
              <h2 className="mb-2.5 text-[18px] font-semibold text-ink">Atoms to beads</h2>
              <DropZone size="dock" title="Drop a structure here" hint="PDB, GRO, ITP, SDF, MOL2 or XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
              <div className="mt-3">
                <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
              </div>
              {error && (
                <p role="alert" className="mt-3 border border-warn px-3.5 py-2 text-[17px] text-warn">
                  {error}
                </p>
              )}
              <button type="button" onClick={onBrowse} className={cx("mt-1 py-2 text-[17px] font-medium text-accent underline decoration-1 underline-offset-4 hover:text-ink", FOCUS)}>
                Or open one of {modelCount ? `${modelCount} ` : "the "}published models
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border border-line bg-paper p-3 sm:p-4">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">Beads to atoms</h2>
                <p className="hidden text-[16px] leading-snug text-muted sm:block">Backmap a Martini run, every stereocentre checked.</p>
              </div>
              <button type="button" onClick={onBack} className={cx("inline-flex h-11 items-center gap-2 border border-accent px-4 text-[17px] font-semibold text-accent transition-colors hover:bg-accent hover:text-on-accent", FOCUS)}>
                Backmap <ArrowRight className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          </div>

          <Preview file={activePreview.file} name={activePreview.name} busy={busy} dark={dark} onPick={setPreviewFile} onOpen={() => onExample(activePreview.file)} />
        </div>
      </section>

      <section aria-label="Validation highlights" className="border-b border-line bg-paper">
        <dl className="mx-auto grid max-w-[1320px] grid-cols-2 gap-x-5 gap-y-5 px-4 py-6 sm:gap-x-8 sm:px-5 sm:py-9 lg:grid-cols-4">
          {PROOF.map((item) => (
            <div key={item.label} className="flex flex-col-reverse justify-end">
              <dt className="mt-1.5 max-w-[32ch] text-[16px] leading-[1.45] text-muted">
                <span className="sm:hidden">{item.short}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </dt>
              <dd className="nums font-display text-[32px] leading-none text-ink sm:text-[40px]">{item.num}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Showcase onExample={onExample} onBack={onBack} />

      <section aria-labelledby="benchmark-heading" className="glide border-t border-line bg-paper">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-5 py-10 sm:py-16">
          <div className="mb-5 flex flex-wrap items-baseline sm:mb-7 justify-between gap-3">
            <h2 id="benchmark-heading" className="font-display text-[28px] leading-tight text-ink sm:text-[36px]">
              Measured on unseen molecules
            </h2>
            <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1.5 text-[17px] font-semibold text-accent underline decoration-1 underline-offset-4", FOCUS)}>
              Full validation <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-5">
            <Benchmark compact />
            <BackBenchmark />
          </div>

          {/* The GROMACS runs of the examples */}
          <div className="mt-5 overflow-hidden rounded-xl border border-line bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-side/50 px-5 py-3">
              <div className="flex items-center gap-2 text-[16px] font-semibold text-ink">
                <CheckCircle2 className="size-4 text-accent" aria-hidden="true" />
                <span>Verified in GROMACS {gmxVersion}</span>
              </div>
              <span className="text-[16px] text-muted">
                Energy minimised, then {gromacsRuns.mdPs} ps of dynamics in steps of {gromacsRuns.dtFs} fs
              </span>
            </div>
            <PhoneFold label={`${gromacsRuns.runs.length} molecules, ${gromacsRuns.runs.reduce((t, r) => t + r.lincsWarnings, 0)} LINCS warnings`} className="max-sm:px-4 max-sm:py-1">
            <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-5">
              {gromacsRuns.runs.map((run) => (
                <div key={run.molecule} className="bg-paper py-2.5 max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 sm:px-4 sm:py-3.5">
                  <p className="text-[16px] font-semibold text-ink">{run.molecule}</p>
                  <p className="nums mt-1 hidden text-[16px] text-muted sm:block">
                    {run.beads} beads in {run.water} waters
                  </p>
                  <p className="nums text-[16px] font-medium text-accent sm:mt-1">
                    {run.lincsWarnings} LINCS warnings
                  </p>
                </div>
              ))}
            </div>
            </PhoneFold>
          </div>
        </div>
      </section>

      <section aria-label="Tool comparison" className="glide border-t border-line bg-canvas">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-5 py-10 sm:py-16">
          <Features />
        </div>
      </section>
    </div>
  );
}
