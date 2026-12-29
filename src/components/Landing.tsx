/** Full-width editorial homepage: minimal copy, immediate interactive workspace, and Bento benchmark/CLI/comparison showcase. */
import { ArrowRight, Check, Copy, Search, Terminal } from "lucide-react";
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
  { file: "ibuprofen.pdb", name: "Ibuprofen", what: "worked out here, 6 beads" },
  { file: "caffeine.pdb", name: "Caffeine", what: "a published model" },
  { file: "ATP.pdb", name: "ATP", what: "charges and virtual sites" },
  { file: "ENAPH.pdb", name: "1-ethylnaphthalene", what: "two fused rings" },
  { file: "cholesterol.sdf", name: "Cholesterol", what: "four fused rings and a tail, 9 beads" },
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
    <section aria-label="CLI and MCP server" className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-[#0b101b] p-5 text-slate-100 shadow-lg">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-slate-700" />
            <span className="size-2.5 rounded-full bg-slate-700" />
            <span className="size-2.5 rounded-full bg-slate-700" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-0.5 font-mono text-[11px] font-medium text-teal-300">
            <Terminal className="size-3" /> CLI &amp; MCP
          </span>
        </div>

        <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-white">Same engine, in your terminal</h3>
        <p className="mt-1 text-[13px] text-slate-400">Script HPC jobs or wire directly into AI agents via MCP.</p>

        <div className="relative mt-4 rounded-xl border border-slate-800 bg-[#060910] p-3.5 font-mono text-[12px] leading-[1.75]">
          <button
            type="button"
            onClick={() => void copy()}
            aria-label="Copy commands"
            className="absolute right-2.5 top-2.5 inline-grid size-7 place-items-center rounded-md border border-slate-800 bg-slate-900 text-slate-400 transition-colors hover:border-slate-700 hover:text-white"
          >
            {copied ? <Check className="size-3.5 text-teal-300" /> : <Copy className="size-3.5" />}
          </button>
          <div className="pr-8">
            <div className="text-slate-500"># Atoms → Martini 3</div>
            <div className="truncate">
              <span className="text-teal-400">$</span> <span className="text-slate-100">barback cg</span> <span className="text-slate-300">ibuprofen.pdb --out model/</span>
            </div>
            <div className="mt-2 text-slate-500"># Beads → checked atoms</div>
            <div className="truncate">
              <span className="text-teal-400">$</span> <span className="text-slate-100">barback backmap</span> <span className="text-slate-300">sys.gro lip.pdb lip.map</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 font-mono text-[11px] text-slate-400">
        <span>Exit codes 0 / 1 / 2 · --json</span>
        <span className="text-teal-300">6 MCP tools</span>
      </div>
    </section>
  );
}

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
  const [shown, ...others] = EXAMPLES;
  return (
    <div>
      <section className="hero-surface border-b border-line/70">
        <div className="mx-auto w-full max-w-[1180px] px-5 pb-10 pt-9 sm:pb-12 sm:pt-12">
          <div className="mx-auto max-w-[700px] text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-paper/80 px-3 py-1 text-[12px] font-medium text-accent shadow-sm backdrop-blur">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              Martini 3 · Local-first · Browser, CLI &amp; MCP
            </span>
            <h1 className="mt-4 text-[34px] font-bold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[46px]">
              Atoms to Martini 3, <span className="text-accent">and back.</span>
            </h1>
            <p className="mx-auto mt-3 max-w-[520px] text-[15.5px] leading-relaxed text-muted">
              Map, type, validate, and backmap GROMACS systems in seconds — nothing leaves your browser.
            </p>
          </div>

          <div className="mt-8 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-1 flex-col">
                <DropZone size="large" title="Drop a structure file" hint="PDB · GRO · ITP · SDF · MOL2 · XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
              </div>
              <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
            </div>
            <div className="min-w-0">
              <Preview file={shown.file} name={shown.name} dark={dark} busy={busy} onOpen={() => onExample(shown.file)} />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {others.slice(0, 4).map((e) => (
              <button
                key={e.file}
                type="button"
                disabled={busy}
                title={e.what}
                aria-label={`${e.name}: ${e.what}`}
                onClick={() => onExample(e.file)}
                className={cx("h-8 rounded-full border border-line bg-paper px-3 text-[12.5px] font-medium text-ink shadow-sm transition-colors hover:border-accent/50 hover:bg-raised disabled:opacity-40", FOCUS)}
              >
                {e.name}
              </button>
            ))}
            <button
              type="button"
              onClick={onBrowse}
              className={cx("inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-paper px-3 text-[12.5px] font-medium text-muted shadow-sm transition-colors hover:border-ink/30 hover:text-ink", FOCUS)}
            >
              <Search className="size-3.5" /> {modelCount ? `${modelCount} models` : "Library"}
            </button>
            <button
              type="button"
              onClick={onBack}
              className={cx("inline-flex h-8 items-center gap-1 rounded-full bg-accent/10 px-3 text-[12.5px] font-medium text-accent transition-colors hover:bg-accent/15", FOCUS)}
            >
              CG → AA Backmap <ArrowRight className="size-3.5" />
            </button>
          </div>

          {error && (
            <p role="alert" className="mx-auto mt-4 max-w-[700px] rounded-xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-center text-[13px] text-warn">
              {error}
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="showcase" className="mx-auto w-full max-w-[1180px] px-5 py-10 sm:py-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-accent">Proven accuracy</p>
            <h2 id="showcase" className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-ink">
              Built for real GROMACS workflows
            </h2>
          </div>
          <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
            Full validation &amp; methodology <ArrowRight className="size-3.5" />
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Benchmark compact />
          <CliCard />
        </div>

        <div className="mt-4">
          <Features />
        </div>
      </section>
    </div>
  );
}
