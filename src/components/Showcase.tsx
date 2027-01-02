/** What Barback hands over: a model with its files, atoms with their checks, and the same from a command line. */
import { ArrowRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import account from "../data/provenance.json";
import { MAX_OPEN } from "../lib/opening";
import { publishedModels, type Provenance } from "../lib/provenance";
import { BeadThumb, CutThumb } from "./Structure";
import { cx, FOCUS, useCopy } from "./ui";
import { WALK } from "./Walk";

const ACCOUNT = account as Provenance;

const CLI_SNIPPET = `# Atoms to Martini 3 (writes .itp, .gro, .ndx, .map, .pdf)
barback cg ibuprofen.pdb --out model/

# Beads back to checked atoms
barback backmap system.gro lipid.pdb lipid.map --out aa/

# Start the local MCP server (stdio)
barback mcp`;

const MCP_TOOLS = [
  { name: "map_to_martini", what: "Map structure to beads & types" },
  { name: "write_martini_files", what: "Return .ndx, .map, .itp, .gro" },
  { name: "check_backmap_files", what: "Pre-flight CG/AA file validation" },
  { name: "backmap_to_atoms", what: "Place atoms & run geometry checks" },
  { name: "find_published_model", what: `Search ${publishedModels((account as Provenance).data)} published models` },
  { name: "explain_bead_type", what: "Decode any Martini 3 bead type" },
];


type Part = "cg" | "back" | "cli";

/** From the atoms to the beads to the files: the same molecule three times, and the topology for whoever wants to read it. */
function ModelPane({ dark, copied, onCopy }: { dark: boolean; copied: "idle" | "copied" | "failed"; onCopy: () => void }) {
  const art = "mx-auto w-full max-w-[16rem]";
  return (
    <div>
      <div className="grid items-center gap-x-4 gap-y-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1.15fr)] sm:py-5">
        <BeadThumb chem={WALK.chem} flat={WALK.flat} atoms={[]} dark={dark} width={150} height={124} bond={24} className={cx(art, "max-sm:hidden")} />
        <ArrowRight className="size-5 text-muted max-sm:hidden" aria-hidden="true" />
        <CutThumb chem={WALK.chem} flat={WALK.flat} beads={WALK.cuts[0].beads} dark={dark} width={150} height={124} bond={24} className={art} title={`${WALK.name} in ${WALK.beads.length} beads`} />
        <ArrowRight className="size-5 text-muted max-sm:hidden" aria-hidden="true" />
        <ul className="divide-y divide-line border-y border-line text-[16px]">
          {WALK.files.map((f) => (
            <li key={f.name} className="py-1.5 font-mono text-ink">{f.name}</li>
          ))}
          <li className="py-1.5 text-ink">GROMACS folder in water</li>
        </ul>
      </div>
      <p className="border-t border-line py-3 text-[16px] text-muted">
        {WALK.name.charAt(0).toUpperCase() + WALK.name.slice(1)}: {WALK.chem.atoms.length} heavy atoms in {WALK.beads.length} beads, {WALK.beads.map((b) => b.type).join(" ")}.
      </p>
      <details className="border-t border-line">
        <summary className={cx("cursor-pointer py-3 text-[16px] font-medium text-accent underline decoration-1 underline-offset-4", FOCUS)}>Read {WALK.files[0].name}</summary>
        <div className="border-t border-line">
          <pre className="max-h-[26rem] overflow-auto bg-side px-4 py-4 font-mono text-[16px] leading-[1.6] text-ink">
            <code>{WALK.itp.trimEnd()}</code>
          </pre>
          <div className="py-2.5">
            <CopyButton state={copied} onCopy={onCopy} />
          </div>
        </div>
      </details>
    </div>
  );
}

function CopyButton({ state, onCopy }: { state: "idle" | "copied" | "failed"; onCopy: () => void }) {
  return (
    <button type="button" onClick={onCopy} className={cx("inline-flex h-11 items-center gap-1.5 border border-line bg-paper px-3 text-[16px] font-medium text-ink transition-colors hover:bg-raised sm:h-9", FOCUS)}>
      {state === "copied" ? <Check className="size-4 text-accent" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      {{ idle: "Copy", copied: "Copied", failed: "Copying was refused" }[state]}
    </button>
  );
}

/** What was checked on the way back, and where the other tool is the better one. */
function BackPane() {
  const { back, backward } = ACCOUNT.checks;
  const counts = [
    { name: "Stereocentres kept", value: `${back.centres - back.flipped} of ${back.centres}` },
    { name: "Rigid torsions kept", value: `${back.doubles - back.turned} of ${back.doubles}` },
    { name: "Rings threaded by a bond", value: String(back.threaded) },
  ];
  return (
    <div>
      <h3 className="text-[17px] font-semibold text-ink">Backmapping test, {back.molecules} molecules</h3>
      <dl className="mt-3 divide-y divide-line border-y border-line text-[17px]">
        {counts.map((c) => (
          <div key={c.name} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-ink">{c.name}</dt>
            <dd className="nums font-semibold text-ink">{c.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-[60ch] text-[16px] leading-relaxed text-muted">
        These checks run on your system too, and the page lists every molecule that fails one. Rectangular and triclinic boxes both work.
        {backward && ` ${backward.tool} gives closer bond lengths; the comparison above says why.`}
      </p>
    </div>
  );
}

function CommandPane({ copied, onCopy }: { copied: "idle" | "copied" | "failed"; onCopy: () => void }) {
  return (
    <div>
      <pre className="overflow-x-auto bg-side px-4 py-4 font-mono text-[16px] leading-[1.7] text-ink">
        <code>{CLI_SNIPPET}</code>
      </pre>
      <div className="py-2.5">
        <CopyButton state={copied} onCopy={onCopy} />
      </div>
      <dl className="grid gap-x-8 gap-y-2.5 border-t border-line py-4 text-[16px] sm:grid-cols-2">
        {MCP_TOOLS.map((tool) => (
          <div key={tool.name} className="min-w-0">
            <dt className="break-words font-mono text-ink">{tool.name}</dt>
            <dd className="text-muted">{tool.what}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Showcase({ dark, onExample, onBack }: { dark: boolean; onExample: (file: string) => void; onBack: () => void }) {
  const [open, setOpen] = useState<Part>("cg");
  const [copied, copy] = useCopy();
  const parts: { key: Part; title: string; body: string; action: { label: string; go: () => void } | null }[] = [
    {
      key: "cg",
      title: "Atoms to beads",
      body: `One file or up to ${MAX_OPEN} at once. Bead types, virtual sites, topology and a GROMACS folder come out.`,
      action: { label: `Open ${WALK.name}`, go: () => onExample(WALK.input) },
    },
    {
      key: "back",
      title: "Beads to atoms",
      body: "Atoms for any molecule, from one reference structure. A ring that gets threaded is built again.",
      action: { label: "Open the way back", go: onBack },
    },
    {
      key: "cli",
      title: "Command line and AI assistants",
      body: `The same engine in scripts, with --json and exit codes, or as ${MCP_TOOLS.length} tools over MCP.`,
      action: null,
    },
  ];
  const shown = parts.find((part) => part.key === open) ?? parts[0];
  return (
    <div>
      <div role="group" aria-label="What comes out" className="flex flex-wrap gap-x-7 border-b border-line">
        {parts.map((part) => (
          <button
            key={part.key}
            type="button"
            aria-pressed={open === part.key}
            aria-controls="what-you-get"
            onClick={() => setOpen(part.key)}
            className={cx("-mb-px min-h-11 border-b-2 text-left text-[17px] transition-colors", FOCUS, open === part.key ? "border-accent font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {part.title}
          </button>
        ))}
      </div>
      <p className="mt-4 max-w-[78ch] text-[17px] leading-[1.5] text-ink">
        {shown.body}
        {shown.action && (
          <>
            {" "}
            <button type="button" onClick={shown.action.go} className={cx("text-accent underline decoration-1 underline-offset-2 hover:text-ink max-sm:min-h-11", FOCUS)}>
              {shown.action.label}
            </button>
          </>
        )}
      </p>
      <div id="what-you-get" aria-live="polite" className="mt-4 min-w-0">
        {open === "cg" ? <ModelPane dark={dark} copied={copied} onCopy={() => void copy(WALK.itp)} /> : open === "back" ? <BackPane /> : <CommandPane copied={copied} onCopy={() => void copy(CLI_SNIPPET)} />}
      </div>
    </div>
  );
}
