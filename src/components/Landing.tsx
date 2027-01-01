/** The first screen: what goes in on the left, a worked example as a figure on the right, and the measured results below. */
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import { EXAMPLES } from "../lib/menu";
import { DropZone, NameBox } from "./DropZone";
import { Preview } from "./Preview";
import { Showcase } from "./Showcase";
import { BackBenchmark, Benchmark, Features } from "./Standing";
import { cx, FOCUS, PageLink } from "./ui";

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
        <div className="mx-auto grid page-width grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-5 sm:py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
          <div>
            <h1 className="font-display text-[34px] leading-[1.1] text-ink sm:text-[46px] xl:text-[54px]">Atoms to Martini 3 beads, and back.</h1>
            <p className="mt-3 max-w-[52ch] text-[17px] leading-[1.55] text-muted sm:mt-4 sm:text-[18px]">
              Get bead types, bonded terms and a GROMACS folder for your molecule, or put atoms back on a bead system. It all runs in your browser.
            </p>

            <div className="mt-5 border border-line bg-paper p-3 sm:mt-7 sm:p-4">
              <h2 className="mb-2.5 text-[18px] font-semibold text-ink">Atoms to beads</h2>
              <DropZone size="dock" title="Drop a structure here" hint="PDB, GRO, ITP, SDF, MOL2 or XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
              {error && (
                <p role="alert" className="mt-3 border border-warn px-3.5 py-2 text-[17px] text-warn">
                  {error}
                </p>
              )}
              <div className="mt-3">
                <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
              </div>
              <button type="button" onClick={onBrowse} className={cx("mt-1 min-h-11 py-2 text-[17px] font-medium text-accent underline decoration-1 underline-offset-4 hover:text-ink", FOCUS)}>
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

      <section aria-labelledby="benchmark-heading" className="bg-paper">
        <div className="mx-auto page-width px-4 sm:px-5 py-10 sm:py-16">
          <div className="mb-5 flex flex-wrap items-baseline sm:mb-7 justify-between gap-3">
            <h2 id="benchmark-heading" className="font-display text-[28px] leading-tight text-ink sm:text-[36px]">
              How it compares
            </h2>
            <PageLink href="?view=models" onGo={onModels} className={cx("inline-flex items-center gap-1.5 text-[17px] font-semibold text-accent underline decoration-1 underline-offset-4", FOCUS)}>
              Full validation <ArrowRight className="size-4" aria-hidden="true" />
            </PageLink>
          </div>

          <div className="space-y-5">
            <Benchmark compact />
            <BackBenchmark />
          </div>
        </div>
      </section>

      <Showcase dark={dark} onExample={onExample} onBack={onBack} />

      <section aria-labelledby="runs-heading" className="border-t border-line bg-paper">
        <div className="mx-auto page-width px-4 sm:px-5 py-10 sm:py-16">
          <h2 id="runs-heading" className="font-display text-[28px] leading-tight text-ink sm:text-[36px]">
            Does it run?
          </h2>
          <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed text-muted">
            These models went into GROMACS {gmxVersion} as written: energy minimised, then {gromacsRuns.mdPs} ps of dynamics in steps of {gromacsRuns.dtFs} fs. LINCS warns when a constraint cannot be kept.
          </p>
          <ul className="mt-5 grid border-t border-line sm:mt-7 sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-5">
            {gromacsRuns.runs.map((run) => (
              <li key={run.molecule} className="border-b border-line py-2.5 max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 sm:py-3.5">
                <p className="text-[17px] font-semibold text-ink">{run.molecule}</p>
                <p className="nums hidden text-[16px] text-muted sm:block">
                  {run.beads} beads, {run.water} waters
                </p>
                <p className="nums text-[16px] text-ink">{run.lincsWarnings} warnings</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-label="Tool comparison" className="border-t border-line bg-canvas">
        <div className="mx-auto page-width px-4 sm:px-5 py-10 sm:py-16">
          <Features />
        </div>
      </section>
    </div>
  );
}
