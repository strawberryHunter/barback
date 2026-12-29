/** The first screen: immediate workspace above the fold, followed by a crisp benchmark and tool-comparison showcase. */
import { ArrowRight } from "lucide-react";
import { DropZone, NameBox } from "./DropZone";
import { Wordmark } from "./Sidebar";
import { Preview } from "./Preview";
import { Benchmark, Features } from "./Standing";
import { cx, FOCUS, Pill } from "./ui";

export interface ExampleFile {
  file: string;
  name: string;
  what: string;
}

export const EXAMPLES: ExampleFile[] = [
  { file: "ibuprofen.pdb", name: "Ibuprofen", what: "worked out here, 6 beads" },
  { file: "caffeine.pdb", name: "Caffeine", what: "a published model" },
  { file: "ATP.pdb", name: "ATP", what: "charges and virtual sites" },
  { file: "ENAPH.pdb", name: "1-ethylnaphthalene", what: "two fused rings" },
  { file: "cholesterol.sdf", name: "Cholesterol", what: "four fused rings and a tail, 9 beads" },
  { file: "aspirin.sdf", name: "Aspirin", what: "an SDF file from PubChem, 5 beads" },
];

export function Landing({ onOpenFiles, onExample, onLookup, seed, onBack, onModels, busy, isHeld, error, dark }: { onOpenFiles: () => void; onExample: (file: string) => void; onLookup: (query: string) => void; seed: { text: string; n: number } | null; onBack: () => void; onModels: () => void; busy: boolean; isHeld: boolean; error: string | null; dark: boolean }) {
  const [shown, ...others] = EXAMPLES;
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1160px] px-5 py-6 sm:py-7">
      <div className="flex flex-wrap items-center gap-2.5">
        <Wordmark className="text-[22px]" />
        <Pill>Martini 3 · Local-first · Browser, CLI &amp; MCP</Pill>
      </div>
      <h1 className="mt-2.5 text-[26px] font-semibold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[32px]">
        Drop a molecule, get its Martini 3 beads
      </h1>
      <p className="mt-1.5 max-w-[680px] text-[14.5px] leading-relaxed text-muted">
        Automatic mapping, bead typing, and a ready-to-run GROMACS folder — or switch above to backmap any coarse-grained system to checked atoms.
      </p>

      <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <div className="flex flex-1 flex-col">
            <DropZone size="large" title="Drop a structure file here" hint="PDB, GRO, ITP, SDF, MOL2 or XYZ · processed locally" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
          </div>
          <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
        </div>
        <div className="min-w-0">
          <Preview file={shown.file} name={shown.name} dark={dark} busy={busy} onOpen={() => onExample(shown.file)} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[11.5px] font-semibold uppercase tracking-wider text-muted">Try an example</span>
        {others.map((e) => (
          <button
            key={e.file}
            type="button"
            disabled={busy}
            title={e.what}
            aria-label={`${e.name}: ${e.what}`}
            onClick={() => onExample(e.file)}
            className={cx("h-8 rounded-full border border-line bg-paper px-3 text-[12.5px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-accent/50 hover:bg-accent/[0.04] disabled:opacity-40 dark:shadow-none", FOCUS)}
          >
            {e.name}
          </button>
        ))}
        <button
          type="button"
          onClick={onBack}
          className={cx("inline-flex h-8 items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-3 text-[12.5px] font-medium text-accent transition-colors hover:bg-accent/15", FOCUS)}
        >
          CG → AA Backmapping <ArrowRight className="size-3.5" />
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-[13.5px] text-warn">
          {error}
        </p>
      )}

      <section aria-labelledby="compares" className="mt-8 border-t border-line/80 pt-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div>
            <h2 id="compares" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
              How Barback compares
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">Benchmarked on unseen published Martini 3 models and validated against GROMACS 2024.5.</p>
          </div>
          <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
            Full validation &amp; models <ArrowRight className="size-3.5" />
          </button>
        </div>
        <div className="mt-4 space-y-4">
          <Benchmark />
          <Features />
        </div>
      </section>
    </div>
  );
}
