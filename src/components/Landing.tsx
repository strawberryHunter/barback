/** Swiss-minimal landing page: left-aligned header, direct interactive workspace, flat benchmark and comparison. */
import { ArrowRight, Check, Copy, Search } from "lucide-react";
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
    <section aria-label="Command line and MCP" className="flex h-full flex-col justify-between rounded-lg border border-line bg-side p-5">
      <div>
        <h3 className="text-[16px] font-semibold text-ink">Command line &amp; MCP</h3>
        <p className="mt-1 text-[13px] text-muted">Same engine for batch scripts, HPC runs, and MCP clients.</p>

        <div className="relative mt-4 rounded-md border border-line bg-paper p-3.5">
          <button
            type="button"
            onClick={() => void copy()}
            aria-label="Copy commands"
            className={cx("absolute right-2 top-2 inline-grid size-7 place-items-center rounded border border-line bg-side text-muted transition-colors hover:text-ink", FOCUS)}
          >
            {copied ? <Check className="size-3.5 text-ink" /> : <Copy className="size-3.5" />}
          </button>
          <pre className="overflow-x-auto pr-9 font-mono text-[12px] leading-[1.7] text-ink">
            <code>{`# Atoms to Martini 3
barback cg ibuprofen.pdb --out model/

# Beads to checked atoms
barback backmap sys.gro lip.pdb lip.map`}</code>
          </pre>
        </div>
      </div>

      <p className="mt-4 border-t border-line pt-3 font-mono text-[11.5px] text-muted">
        Node CLI (--json, exit codes 0/1/2) · 6 MCP tools
      </p>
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
    <div className="mx-auto w-full max-w-[1140px] px-5 pb-12 pt-9 sm:pt-11">
      <div className="max-w-[680px]">
        <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.02em] text-ink sm:text-[34px]">
          Atoms to Martini 3, and back
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          Map atomistic structures to Martini 3 beads or backmap coarse-grained systems to atoms. Runs locally in your browser.
        </p>
      </div>

      <div className="mt-7 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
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

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="mr-0.5 text-[12.5px] text-muted">Examples:</span>
        {others.slice(0, 4).map((e) => (
          <button
            key={e.file}
            type="button"
            disabled={busy}
            title={e.what}
            aria-label={`${e.name}: ${e.what}`}
            onClick={() => onExample(e.file)}
            className={cx("h-8 rounded-md border border-line bg-paper px-3 text-[12.5px] font-medium text-ink transition-colors hover:bg-raised disabled:opacity-40", FOCUS)}
          >
            {e.name}
          </button>
        ))}
        <button
          type="button"
          onClick={onBrowse}
          className={cx("inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-[12.5px] text-muted transition-colors hover:bg-raised hover:text-ink", FOCUS)}
        >
          <Search className="size-3.5" /> {modelCount ? `${modelCount} models` : "Library"}
        </button>
        <button
          type="button"
          onClick={onBack}
          className={cx("inline-flex h-8 items-center gap-1 rounded-md border border-line bg-side px-3 text-[12.5px] font-medium text-ink transition-colors hover:bg-raised", FOCUS)}
        >
          Beads → Atoms <ArrowRight className="size-3.5" />
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[13px] text-warn">
          {error}
        </p>
      )}

      <section aria-labelledby="benchmark-heading" className="mt-10 border-t border-line pt-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="benchmark-heading" className="text-[18px] font-semibold tracking-[-0.01em] text-ink">
            Benchmark
          </h2>
          <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
            Full validation <ArrowRight className="size-3.5" />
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
