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

const GROUP: Record<SourceKey, string> = { sm: "Small molecules", met: "Metabolites", sol: "Solvents", lip: "Ionizable lipids" };
const ORDER: SourceKey[] = ["sm", "met", "sol", "lip"];

/** The glass: a martini glass, after the force field, that holds three beads, largest to smallest, as the R, S and T beads of Martini 3. The glass takes the colour of the text around it, the beads the accent. */
export function Logo({ className, label = "Barback" }: { className?: string; label?: string | null }) {
  return (
    <svg viewBox="0 0 20 28" className={className} {...(label === null ? { "aria-hidden": true } : { role: "img", "aria-label": label })}>
      <circle cx="7.6" cy="6" r="2.2" className="fill-accent" />
      <circle cx="12.2" cy="6.4" r="1.8" className="fill-accent" opacity="0.75" />
      <circle cx="10" cy="10" r="1.3" className="fill-accent" opacity="0.55" />
      <path d="M2.5 3H17.5L10 13.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 13.5V25M5.2 25.3H14.8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** The name as it is drawn: Bar, the glass, Back. Read out as one word. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Barback" className={cx("inline-flex items-center font-semibold tracking-tight text-ink", className)}>
      <span aria-hidden="true">Bar</span>
      <Logo label={null} className="mx-[0.06em] h-[1.3em] w-auto shrink-0" />
      <span aria-hidden="true">Back</span>
    </span>
  );
}

/** What the main part of the page shows: the two ways of working, and the two pages to read. */
export type View = "molecule" | "back" | "guide" | "models";

const NAV = "flex w-full items-center gap-2 rounded-lg border px-2 py-2 text-[17.5px]";
const navTone = (on: boolean) => (on ? "border-accent/50 bg-paper text-ink" : "border-transparent text-muted hover:bg-raised hover:text-ink");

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
      <div className="flex items-center gap-2 px-4 py-3.5">
        <Wordmark className="text-[21px]" />
        <span className="text-[16.5px] text-muted">v{version}</span>
      </div>

      {/* everything between the name and the footer scrolls as one, so nothing is squeezed when more is open */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
      {/* files are dropped and opened in the main part only; a molecule can still be asked for by name while others are open */}
      {view === "molecule" && files.length > 0 && (
        <div className="px-3">
          <NameBox size="side" busy={busy} onLookup={onLookup} seed={seed} />
        </div>
      )}

      {files.length > 0 && (
        <nav className="mt-4 px-3" aria-label="Open molecules">
          <h2 className="px-1 pb-1.5 text-[16.5px] font-semibold text-ink">Open</h2>
          <ul className="space-y-1">
            {files.map((file) =>
              file.molecules.map((m, i) => {
                const on = view === "molecule" && active?.file === file.id && active.molecule === i;
                return (
                  <li key={`${file.id}-${i}`} className="group relative">
                    <button type="button" onClick={() => onPick(file.id, i)} className={cx("flex w-full items-center gap-2 rounded-lg border px-1.5 py-1.5 text-left", FOCUS, on ? "border-accent/50 bg-paper" : "border-transparent hover:bg-raised")}>
                      <span className="shrink-0 overflow-hidden rounded border border-line bg-paper">
                        <MoleculeThumb molecule={m} dark={dark} width={52} height={36} className="h-9 w-[52px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] text-ink">{m.name}</span>
                        <span className="block truncate text-[16.5px] text-muted">{m.beads.length} beads</span>
                      </span>
                    </button>
                    {i === 0 && (
                      <IconButton label={`Close ${file.title}`} onClick={() => onClose(file.id)} className="absolute right-0.5 top-0.5 size-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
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

      <div className="mt-4 px-3">
        <button type="button" onClick={() => onView("guide")} aria-current={view === "guide"} className={cx(NAV, FOCUS, navTone(view === "guide"))}>
          <BookOpen className="size-3.5" /> Bead types
        </button>
        <button type="button" onClick={() => onView("models")} aria-current={view === "models"} className={cx(NAV, "mt-1", FOCUS, navTone(view === "models"))}>
          <Layers className="size-3.5" /> Models and validation
        </button>
      </div>

      <div className="mt-4 px-3">
        {/* the search stays in sight while the list of models scrolls under it */}
        <div className="sticky top-0 z-10 bg-side pb-1.5 pt-1">
        <h2 className="px-1 pb-1.5 text-[16.5px] font-semibold text-ink">Published models</h2>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <span className="sr-only">Search the published Martini 3 models</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={models.length === 0 ? "Search the models" : `Search ${models.length} models`}
            className={cx("h-9 w-full rounded-lg border border-line bg-paper pl-7 pr-2 text-[17px] text-ink placeholder:text-muted", FOCUS)}
          />
        </label>
        </div>
        <div>
          {found.length === 0 && <p className="px-1 py-2 text-[16.5px] text-muted">{models.length === 0 ? "Reading the published models\u2026" : "No published model goes by that name."}</p>}
          {ORDER.filter((src) => found.some((m) => m.src === src)).map((src) => (
            <div key={src} className="pb-1">
              <h3 className="px-1 pt-1.5 text-[16.5px] text-muted">
                {GROUP[src]} <span className="nums">{found.filter((m) => m.src === src).length}</span>
              </h3>
              <ul>
                {found
                  .filter((m) => m.src === src)
                  .map((m) => (
                    <li key={m.key}>
                      <button type="button" onClick={() => onModel(m.key)} className={cx("flex w-full items-baseline gap-2 rounded-md px-1.5 py-1 text-left hover:bg-raised", FOCUS)}>
                        <span className="min-w-0 flex-1 truncate text-[17px] text-ink">{m.name || m.id}</span>
                        <span className="nums shrink-0 text-[16.5px] text-muted">{m.beads}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      </div>

      <footer className="space-y-2 border-t border-line px-3 py-3">
        <p className="text-[16.5px] leading-relaxed text-muted">Your files stay in this browser. Only what you ask PubChem leaves it: a name or SMILES you type, or a log P you look up.</p>
        <div className="flex items-center gap-1">
          <IconButton label={`Theme: ${theme}`} onClick={() => onTheme(NEXT[theme])}>
            <ThemeIcon className="size-4" />
          </IconButton>
          <a href="https://github.com/strawberryHunter/barback" target="_blank" rel="noreferrer" aria-label="Barback on GitHub" title="Barback on GitHub" className={cx("inline-grid size-8 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink", FOCUS)}>
            <Github className="size-4" />
          </a>
        </div>
      </footer>
    </div>
  );
}
