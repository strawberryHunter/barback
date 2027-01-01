/** The left side: what is open, the bead type guide, the account of models and data, and the published models to search. The two ways of working are chosen in the bar on top. */
import { BookOpen, Github, Layers, Monitor, Moon, Search, Sun, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import type { CatalogueEntry, SourceKey } from "../lib/library";
import type { ThemeMode } from "../theme";
import { NameBox } from "./DropZone";
import { MoleculeThumb } from "./Structure";
import { cx, FOCUS, IconButton } from "./ui";

export interface OpenFile {
  id: number;
  title: string;
  molecules: Pick<MoleculeResult, "name" | "formula" | "beads" | "chem" | "xyz" | "flat">[];
}

const GROUP: Record<SourceKey, string> = { sm: "Small molecules", met: "Metabolites", sol: "Solvents", lip: "Ionizable lipids", ste: "Steroid hormones", aa: "Amino acids (Gly-X-Gly)" };
const ORDER: SourceKey[] = ["sm", "met", "sol", "lip", "ste", "aa"];

/** The glass: a martini glass, after the force field, that holds three beads, largest to smallest, as the R, S and T beads of Martini 3. */
export function Logo({ className, label = "Barback" }: { className?: string; label?: string | null }) {
  return (
    <svg viewBox="0 0 20 28" className={className} {...(label === null ? { "aria-hidden": true } : { role: "img", "aria-label": label })}>
      <path d="M4.2 5.4H15.8L10 13.2Z" className="fill-accent/15" />
      <circle cx="7.6" cy="6" r="2.2" fill="#3b82f6" />
      <circle cx="12.2" cy="6.4" r="1.8" fill="#10b981" />
      <circle cx="10" cy="10" r="1.3" fill="#f59e0b" />
      <path d="M2.5 3H17.5L10 13.5Z" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M10 13.5V25M5.2 25.3H14.8" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

/** The name as it is drawn: Bar, the glass, Back. Read out as one word. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Barback" className={cx("inline-flex items-center font-semibold tracking-[-0.02em] text-ink", className)}>
      <span aria-hidden="true">Bar</span>
      <Logo label={null} className="mx-[0.04em] h-[1.18em] w-auto shrink-0" />
      <span aria-hidden="true">Back</span>
    </span>
  );
}

/** What the main part of the page shows: the two ways of working, and the pages to read; "method" says how the numbers of "models" were measured. */
export type View = "molecule" | "back" | "guide" | "models" | "method" | "engine";

const NAV = "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[16px] font-medium transition-colors";
const navTone = (on: boolean) => (on ? "border-accent/40 bg-paper text-ink card" : "border-transparent text-muted hover:bg-raised hover:text-ink");

const NEXT: Record<ThemeMode, ThemeMode> = { system: "light", light: "dark", dark: "system" };

export function Sidebar({
  files,
  active,
  onLookup,
  busy,
  seed,
  onPick,
  onClose,
  view,
  onView,
  models,
  onModel,
  theme,
  onTheme,
  dark,
  version,
}: {
  files: OpenFile[];
  active: { file: number; molecule: number } | null;
  /** a name or a SMILES string to fetch from PubChem */
  onLookup: (query: string) => void;
  busy: boolean;
  /** a line pasted on the page, for the name box */
  seed: { text: string; n: number } | null;
  onPick: (file: number, molecule: number) => void;
  onClose: (file: number) => void;
  view: View;
  onView: (view: View) => void;
  models: CatalogueEntry[];
  onModel: (key: string) => void;
  theme: ThemeMode;
  onTheme: (mode: ThemeMode) => void;
  dark: boolean;
  version: string;
}) {
  const [query, setQuery] = useState("");
  const found = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return models;
    return models.filter((m) => m.name.toLowerCase().includes(text) || m.id.toLowerCase().includes(text));
  }, [models, query]);
  const ThemeIcon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line/70 px-3.5">
        <Wordmark className="text-[17px]" />
        <span className="rounded-full bg-raised px-1.5 py-0.5 font-mono text-[16px] font-medium leading-none text-muted">v{version}</span>
      </div>

      {/* everything between the name and the footer scrolls as one, so nothing is squeezed when more is open */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-3 pt-3">
        {/* files are dropped and opened in the main part only; a molecule can still be asked for by name while others are open */}
        {view === "molecule" && files.length > 0 && (
          <div className="mb-3 px-3">
            <NameBox size="side" busy={busy} onLookup={onLookup} seed={seed} />
          </div>
        )}

        {files.length > 0 && (
          <nav className="mb-4 px-2.5" aria-label="Open molecules">
            <h2 className="px-1.5 pb-1.5 text-[16px] font-semibold uppercase tracking-wider text-muted">Open</h2>
            <ul className="space-y-0.5">
              {files.map((file) =>
                file.molecules.map((m, i) => {
                  const on = view === "molecule" && active?.file === file.id && active.molecule === i;
                  return (
                    <li key={`${file.id}-${i}`} className="group relative">
                      <button type="button" onClick={() => onPick(file.id, i)} className={cx("flex w-full items-center gap-2 rounded-lg border px-1.5 py-1 text-left transition-colors", FOCUS, on ? "border-accent/40 bg-paper card" : "border-transparent hover:bg-raised")}>
                        <span className="shrink-0 overflow-hidden rounded border border-line bg-paper">
                          <MoleculeThumb molecule={m} dark={dark} width={44} height={30} className="h-[30px] w-[44px]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[16px] font-medium leading-tight text-ink">{m.name}</span>
                          <span className="nums block truncate text-[16px] leading-tight text-muted">{m.beads.length} beads</span>
                        </span>
                      </button>
                      {i === 0 && (
                        <IconButton label={`Close ${file.title}`} onClick={() => onClose(file.id)} className="absolute right-1 top-1/2 size-6 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
                          <X className="size-3" />
                        </IconButton>
                      )}
                    </li>
                  );
                }),
              )}
            </ul>
          </nav>
        )}

        <div className="space-y-0.5 px-2.5">
          <button type="button" onClick={() => onView("guide")} aria-current={view === "guide"} className={cx(NAV, FOCUS, navTone(view === "guide"))}>
            <BookOpen className="size-4 shrink-0" /> Bead types
          </button>
          <button type="button" onClick={() => onView("models")} aria-current={view === "models" || view === "method" || view === "engine"} className={cx(NAV, FOCUS, navTone(view === "models" || view === "method" || view === "engine"))}>
            <Layers className="size-4 shrink-0" /> Models and validation
          </button>
        </div>

        <div className="mt-4 px-2.5">
          {/* the search stays in sight while the list of models scrolls under it */}
          <div className="sticky top-0 z-10 bg-side pb-1.5 pt-1">
            <h2 className="px-1.5 pb-1.5 text-[16px] font-semibold uppercase tracking-wider text-muted">Published models</h2>
            <label className="relative block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <span className="sr-only">Search the published Martini 3 models</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={models.length === 0 ? "Search models" : `Search ${models.length} models`}
                className={cx("h-8 w-full rounded-lg border border-line bg-paper pl-8 pr-2.5 text-[16px] text-ink placeholder:text-muted", FOCUS)}
              />
            </label>
          </div>
          <div>
            {found.length === 0 && <p className="px-1.5 py-2 text-[16px] text-muted">{models.length === 0 ? "Reading published models\u2026" : "No published model matches."}</p>}
            {ORDER.filter((src) => found.some((m) => m.src === src)).map((src) => (
              <div key={src} className="pb-1.5">
                <h3 className="flex items-center justify-between px-1.5 pb-0.5 pt-2 text-[16px] font-semibold uppercase tracking-wider text-muted">
                  <span>{GROUP[src]}</span>
                  <span className="nums font-mono font-normal">{found.filter((m) => m.src === src).length}</span>
                </h3>
                <ul className="space-y-px">
                  {found
                    .filter((m) => m.src === src)
                    .map((m) => (
                      <li key={m.key}>
                        <button type="button" onClick={() => onModel(m.key)} className={cx("flex w-full items-baseline gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-raised", FOCUS)}>
                          <span className="min-w-0 flex-1 truncate text-[16px] text-ink">{m.name || m.id}</span>
                          <span className="nums shrink-0 font-mono text-[16px] text-muted">{m.beads}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      <footer className="space-y-2 border-t border-line/70 px-3 py-2.5">
        <p className="text-[16px] leading-snug text-muted">Files stay in this browser. Only a PubChem name, SMILES, or log P lookup leaves it.</p>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-0.5">
            <IconButton label={`Theme: ${theme}`} onClick={() => onTheme(NEXT[theme])} className="size-7">
              <ThemeIcon className="size-3.5" />
            </IconButton>
            <a href="https://github.com/strawberryHunter/barback" target="_blank" rel="noreferrer" aria-label="Barback on GitHub" title="Barback on GitHub" className={cx("inline-grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink", FOCUS)}>
              <Github className="size-3.5" />
            </a>
          </div>
          <span className="font-mono text-[16px] capitalize text-muted">{theme}</span>
        </div>
      </footer>
    </div>
  );
}
