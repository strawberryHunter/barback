/** Editorial atelier homepage: Instrument Serif display typography, dark obsidian 3D theater, open architectural layout. */
import { ArrowRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import { DropZone, NameBox } from "./DropZone";
import { Preview } from "./Preview";
import { BackBenchmark, Benchmark, Features, PROOF } from "./Standing";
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
    } catch (e) {
      // the browser refused the clipboard: the commands stay on the screen to be selected by hand
      console.warn("Barback could not copy the commands:", e);
    }
  };
  return (
    <section
      aria-label="Command line and MCP"
      className="studio-card flex h-full flex-col justify-between rounded-2xl p-6 text-white ring-1 ring-black/15 dark:ring-white/10"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[16px] uppercase tracking-[0.08em] text-sky-400/90">CLI · MCP</p>
            <h3 className="mt-1.5 font-display text-[28px] font-normal leading-tight text-white">
              On the <em className="italic">command line</em>
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void copy()}
            aria-label="Copy commands"
            className={cx(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-[16px] font-medium text-white/75 transition-colors hover:bg-white/15 hover:text-white",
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

        <p className="mt-2.5 text-[18px] leading-relaxed text-white/60">
          The same mapping and the same checks in a batch script, or over MCP for an AI assistant.
        </p>

        <pre className="mt-5 overflow-x-auto rounded-xl border border-white/[0.08] bg-black/45 p-4 font-mono text-[17px] leading-[1.8]">
          <code>
            <span className="text-white/45">{"# Atoms to Martini 3\n"}</span>
            <span className="text-sky-400">{"barback cg"}</span>
            <span className="text-white/90">{" ibuprofen.pdb --out model/\n\n"}</span>
            <span className="text-white/45">{"# Beads to checked atoms\n"}</span>
            <span className="text-sky-400">{"barback backmap"}</span>
            <span className="text-white/90">{" sys.gro lip.pdb lip.map"}</span>
          </code>
        </pre>
      </div>

      <p className="mt-5 border-t border-white/10 pt-3.5 font-mono text-[16px] text-white/50">
        --json, exit codes 0 / 1 / 2, 6 MCP tools
      </p>
    </section>
  );
}

/** The three things the tool does, each under the direction or the command it stands for. */
const WORKFLOW: { tag: string; title: string; body: string }[] = [
  {
    tag: "AA → CG",
    title: "Atoms to beads",
    body: "Drop a PDB, GRO, SDF or MOL2 file. Get the Martini 3 bead types, virtual sites, geometry checks and a GROMACS folder that runs.",
  },
  {
    tag: "CG → AA",
    title: "Beads back to atoms",
    body: "Put the atoms back on a Martini .gro with a .map file. Stereocentres, bond lengths and bonds through rings are checked.",
  },
  {
    tag: "CLI · MCP",
    title: "The same engine, scripted",
    body: "Run it in batch scripts with --json and exit codes 0, 1 and 2, or let an AI assistant call its 6 MCP tools.",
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
    <div className="mx-auto w-full max-w-[1240px] px-5">
      {/* 1. Asymmetric Editorial Hero */}
      <section className="pb-14 pt-10 sm:pb-16 sm:pt-14">
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,5.3fr)_minmax(0,6.7fr)] lg:gap-12">
          <div className="min-w-0">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-line/90 bg-paper/85 px-3 py-1 text-[16px] font-medium tracking-[0.04em] text-muted backdrop-blur-sm">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              <span className="whitespace-nowrap font-mono uppercase">
                Martini 3 · AA ⇄ CG<span className="hidden sm:inline"> · Browser &amp; CLI</span>
              </span>
            </div>
            <h1 className="font-display text-[56px] font-normal leading-[0.94] tracking-[-0.028em] text-ink sm:text-[80px]">
              Martini 3, <em className="block italic">both ways.</em>
            </h1>
            <p className="mt-5 max-w-[29rem] text-[17.5px] leading-[1.55] text-ink/70 sm:text-[18.5px]">
              Map atomistic structures to Martini 3 beads or backmap coarse-grained systems to checked atoms. Runs locally in your browser.
            </p>

            {/* Unified Upload & SMILES Command Dock */}
            <div className="mt-7 space-y-2 rounded-2xl border border-line/90 bg-paper/95 p-2.5 shadow-[0_16px_42px_-18px_rgba(15,23,42,0.14)] backdrop-blur-md dark:shadow-[0_20px_48px_-18px_rgba(0,0,0,0.5)]">
              <DropZone
                size="dock"
                title="Drop a structure file"
                hint="PDB, GRO, ITP, SDF, MOL2, XYZ"
                isHeld={isHeld}
                busy={busy}
                onChoose={onOpenFiles}
              />
              <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2 text-[17px] text-warn">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[16px] text-muted">
              <button type="button" onClick={onBrowse} className={cx("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap transition-colors hover:text-ink", FOCUS)}>
                <span>Browse {modelCount ? `${modelCount} models` : "the models"}</span>
                <kbd className="rounded border border-line bg-paper px-1.5 py-0.5 font-mono text-[16px] text-muted">⌘K</kbd>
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
      <section aria-label="Validation highlights" className="border-y border-line/90 py-11">
        <dl className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line/90">
          {PROOF.map((item, idx) => (
            <div key={item.label} className={cx("flex flex-col-reverse justify-end", idx > 0 && "lg:pl-7", idx < PROOF.length - 1 && "lg:pr-7")}>
              <dt className="mt-2.5 text-[17px] leading-[1.5] text-muted">{item.label}</dt>
              <dd className="nums font-display text-[48px] font-normal leading-none tracking-[-0.025em] text-ink sm:text-[56px]">{item.num}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 3. Open Editorial Workflow Strip */}
      <section aria-label="How Barback works" className="glide border-b border-line/90 py-14">
        <div className="grid gap-8 md:grid-cols-3 md:gap-10">
          {WORKFLOW.map((item, idx) => (
            <div key={item.tag}>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[16px] text-muted/75">{String(idx + 1).padStart(2, "0")}</span>
                <span className="inline-block rounded-md border border-line bg-paper px-2 py-0.5 font-mono text-[16px] font-medium tracking-[0.02em] text-ink">{item.tag}</span>
              </div>
              <h2 className="mt-4 font-display text-[30px] font-normal leading-[1.15] text-ink">{item.title}</h2>
              <p className="mt-2.5 text-[18px] leading-[1.6] text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Benchmark & Dark Studio CLI Split */}
      <section aria-labelledby="benchmark-heading" className="glide border-b border-line/90 py-14">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="benchmark-heading" className="font-display text-[38px] font-normal leading-tight tracking-[-0.015em] text-ink sm:text-[46px]">
            Measured, <em className="italic">and scriptable</em>
          </h2>
          <button type="button" onClick={onModels} className={cx("inline-flex items-center gap-1 text-[17px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
            Full validation <ArrowRight className="size-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Benchmark compact />
          <CliCard />
        </div>
        <div className="mt-5">
          <BackBenchmark />
        </div>
      </section>

      {/* 5. Open Editorial Comparison Matrix */}
      <section aria-label="Tool comparison" className="glide py-14">
        <Features />
      </section>
    </div>
  );
}
