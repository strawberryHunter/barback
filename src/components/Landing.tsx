/** The first screen, set as the menu card of a bar: the house list, the molecule in its niche, and the order. */
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import { EXAMPLES } from "../lib/menu";
import { DropZone, NameBox } from "./DropZone";
import { Preview } from "./Preview";
import { Showcase } from "./Showcase";
import { BackBenchmark, Benchmark, Features, PROOF } from "./Standing";
import { cx, FOCUS } from "./ui";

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
}) {
  const [previewFile, setPreviewFile] = useState(EXAMPLES[0].file);
  const activePreview = EXAMPLES.find((e) => e.file === previewFile) ?? EXAMPLES[0];
  const gmxVersion = gromacsRuns.gmxVersion.split("-")[0];

  return (
    <div className="w-full">
      {/* The menu card */}
      <section className="house px-3 pb-9 pt-3 sm:px-5 sm:pt-5">
        <div className="menu-card mx-auto max-w-[1320px]">
          <div className="px-5 pb-6 pt-7 text-center sm:pb-7 sm:pt-8">
            <h1 className="font-display text-[44px] leading-[1.02] text-ink sm:text-[64px] lg:text-[76px]">Martini 3, both ways.</h1>
            <p className="mx-auto mt-3 max-w-[56ch] text-balance text-[18px] leading-[1.5] text-muted">
              Turn atoms into Martini 3 beads, or put checked atoms back on a bead system. It all runs in your browser.
            </p>
          </div>

          <div className="grid border-t border-accent lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)] xl:grid-cols-[minmax(0,20.5rem)_minmax(0,1fr)_minmax(0,21rem)]">
            <div className="px-3 py-6 sm:px-5 lg:col-span-2 xl:col-span-1">
              <h2 className="font-display text-[28px] leading-none text-accent">House list</h2>
              <ul className="mt-4 grid grid-cols-2 gap-x-2 sm:gap-x-6 lg:grid-cols-3 xl:block">
                {EXAMPLES.map((ex) => {
                  const on = ex.file === previewFile;
                  return (
                    <li key={ex.file} className="border-b border-line">
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPreviewFile(ex.file)}
                        className={cx("block h-full w-full px-1.5 py-2 text-left sm:px-2.5 transition-colors", FOCUS, on ? "bg-accent text-on-accent" : "text-ink hover:bg-raised")}
                      >
                        <span className="block items-baseline gap-1.5 text-[16px] sm:text-[17px] font-semibold sm:flex">
                          <span className="block sm:whitespace-nowrap">{ex.name}</span>
                          <span className="leader hidden sm:block" aria-hidden="true" />
                          <span className="nums whitespace-nowrap font-normal sm:font-semibold">{ex.beads} beads</span>
                        </span>
                        <span className={cx("hidden text-[16px] leading-snug sm:block", on ? "text-on-accent" : "text-muted")}>{ex.what}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <button type="button" onClick={onBrowse} className={cx("mt-4 inline-flex items-center gap-2 text-[17px] font-semibold text-accent hover:text-ink", FOCUS)}>
                <span className="underline decoration-1 underline-offset-4">All {modelCount ? `${modelCount} published models` : "published models"}</span>
                <kbd className="hidden border sm:inline border-line px-1.5 py-0.5 font-mono text-[16px] font-normal leading-none text-muted">⌘K</kbd>
              </button>
            </div>

            <div className="border-t border-accent px-3 py-6 sm:px-5 xl:border-l xl:border-t-0">
              <Preview file={activePreview.file} name={activePreview.name} busy={busy} onOpen={() => onExample(activePreview.file)} />
            </div>

            <div className="flex flex-col border-t border-accent px-3 py-6 sm:px-5 lg:border-l xl:border-t-0">
              <h2 className="font-display text-[28px] leading-none text-accent">Bring your own</h2>
              <div className="mt-4">
                <DropZone size="dock" title="Drop a structure here" hint="PDB, GRO, ITP, SDF, MOL2 or XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
              </div>
              <p className="mb-2 mt-5 text-[17px] text-ink">Or say what it is:</p>
              <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
              {error && (
                <p role="alert" className="mt-3 border border-warn px-3.5 py-2 text-[17px] text-warn">
                  {error}
                </p>
              )}
              <div className="mt-7 border-t border-accent pt-5 lg:mt-auto">
                <h2 className="font-display text-[28px] leading-none text-accent">The other way</h2>
                <p className="mt-2.5 text-[17px] leading-snug text-muted">Have a bead system from a Martini run? Get its atoms back, with every stereocentre checked.</p>
                <button
                  type="button"
                  onClick={onBack}
                  className={cx("mt-4 flex h-12 w-full items-center justify-center gap-2 border border-accent text-[18px] font-semibold text-accent transition-colors hover:bg-accent hover:text-on-accent", FOCUS)}
                >
                  Beads to atoms <ArrowRight className="size-[18px]" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* The bill: what was measured, torn off under the menu */}
      <div className="house">
        <section aria-label="Validation highlights" className="brass torn">
          <dl className="mx-auto grid max-w-[1320px] gap-x-8 gap-y-6 px-5 pb-7 pt-9 sm:grid-cols-2 lg:grid-cols-4">
            {PROOF.map((item) => (
              <div key={item.label} className="flex flex-col-reverse justify-end">
                <dt className="mt-1.5 max-w-[32ch] text-[16px] leading-[1.45] text-muted">{item.label}</dt>
                <dd className="font-display text-[42px] leading-none text-ink">{item.num}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <Showcase onExample={onExample} onBack={onBack} />

      <section aria-labelledby="benchmark-heading" className="glide border-t border-line bg-paper">
        <div className="mx-auto max-w-[1240px] px-5 py-16">
          <div className="mb-7 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="benchmark-heading" className="font-display text-[34px] leading-tight text-ink sm:text-[44px]">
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
            <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-5">
              {gromacsRuns.runs.map((run) => (
                <div key={run.molecule} className="bg-paper px-4 py-3.5">
                  <p className="text-[16px] font-semibold text-ink">{run.molecule}</p>
                  <p className="nums mt-1 text-[16px] text-muted">
                    {run.beads} beads in {run.water} waters
                  </p>
                  <p className="nums mt-1 text-[16px] font-medium text-accent">
                    {run.lincsWarnings} LINCS warnings
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Tool comparison" className="glide border-t border-line bg-canvas">
        <div className="mx-auto max-w-[1240px] px-5 py-16">
          <Features />
        </div>
      </section>
    </div>
  );
}
