/** The left side: what is open, the bead type guide, the account of models and data, and the published models to search. */
import { Atom, BookOpen, Boxes, Github, Layers, Monitor, Moon, Search, Sun, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import type { CatalogueEntry, SourceKey } from "../lib/library";
import type { ThemeMode } from "../theme";
import { DropZone, NameBox } from "./DropZone";
import { MoleculeThumb } from "./Structure";
import { cx, FOCUS, IconButton } from "./ui";

export interface OpenFile {
  id: number;
  title: string;
  molecules: Pick<MoleculeResult, "name" | "formula" | "beads" | "chem" | "xyz" | "flat">[];
}

const GROUP: Record<SourceKey, string> = { sm: "Small molecules", met: "Metabolites", sol: "Solvents", lip: "Ionizable lipids" };
const ORDER: SourceKey[] = ["sm", "met", "sol", "lip"];

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="Barback">
      {/* a cocktail pick with three olives, largest to smallest: the R, S and T beads */}
      <path d="M26.5 5.5 9 23" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="21.6" cy="10.4" r="4.3" fill="currentColor" opacity="0.9" />
      <circle cx="14.6" cy="17.4" r="3.4" fill="currentColor" opacity="0.65" />
      <circle cx="8.8" cy="23.2" r="2.5" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

/** What the main part of the page shows: the two ways of working, and the two pages to read. */
export type View = "molecule" | "back" | "guide" | "models";

const NAV = "flex w-full items-center gap-2 rounded-lg border px-2 py-2 text-[16.5px]";
const navTone = (on: boolean) => (on ? "border-accent/50 bg-paper text-ink" : "border-transparent text-muted hover:bg-raised hover:text-ink");

const NEXT: Record<ThemeMode, ThemeMode> = { system: "light", light: "dark", dark: "system" };

export function Sidebar({
  files,
  active,
  onOpenFiles,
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
  isHeld,
}: {
  files: OpenFile[];
  active: { file: number; molecule: number } | null;
  onOpenFiles: () => void;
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
  /** files are being dragged over the page */
  isHeld: boolean;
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
        <Logo className="size-6 text-accent" />
        <span className="text-[18.5px] font-semibold text-ink">Barback</span>
        <span className="text-[15.5px] text-muted">v{version}</span>
      </div>

      {/* everything between the name and the footer scrolls as one, so nothing is squeezed when more is open */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
      <nav className="px-3" aria-label="What to do">
        <button type="button" onClick={() => onView("molecule")} aria-current={view === "molecule"} className={cx(NAV, FOCUS, navTone(view === "molecule"))}>
          <Boxes className="size-3.5" /> Atoms to beads
        </button>
        <button type="button" onClick={() => onView("back")} aria-current={view === "back"} className={cx(NAV, "mt-1", FOCUS, navTone(view === "back"))}>
          <Atom className="size-3.5" /> Beads to atoms
        </button>
      </nav>

      <div className="mt-3 px-3">
        <DropZone
          size="side"
          title={view === "back" ? "Drop beads, atoms and maps" : "Drop a structure file"}
          hint={view === "back" ? ".gro, .pdb, .map, .itp, or click to choose" : "PDB, GRO, SDF, MOL2, or click to choose"}
          isHeld={isHeld}
          onChoose={onOpenFiles}
        />
        {/* the way back takes whole systems, which have no name to look up; the empty first screen has a box of its own */}
        {view !== "back" && files.length > 0 && (
          <div className="mt-3">
            <NameBox size="side" busy={busy} onLookup={onLookup} seed={seed} />
          </div>
        )}
      </div>

      {files.length > 0 && (
        <nav className="mt-4 px-3" aria-label="Open molecules">
          <h2 className="px-1 pb-1.5 text-[15.5px] font-semibold text-ink">Open</h2>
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
                        <span className="block truncate text-[16px] text-ink">{m.name}</span>
                        <span className="block truncate text-[15.5px] text-muted">{m.beads.length} beads</span>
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
          <Layers className="size-3.5" /> Models and data
        </button>
      </div>

      <div className="mt-4 px-3">
        {/* the search stays in sight while the list of models scrolls under it */}
        <div className="sticky top-0 z-10 bg-side pb-1.5 pt-1">
        <h2 className="px-1 pb-1.5 text-[15.5px] font-semibold text-ink">Published models</h2>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <span className="sr-only">Search the published Martini 3 models</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={models.length === 0 ? "Search the models" : `Search ${models.length} models`}
            className={cx("h-9 w-full rounded-lg border border-line bg-paper pl-7 pr-2 text-[16px] text-ink placeholder:text-muted", FOCUS)}
          />
        </label>
        </div>
        <div>
          {found.length === 0 && <p className="px-1 py-2 text-[15.5px] text-muted">{models.length === 0 ? "Reading the published models\u2026" : "No published model goes by that name."}</p>}
          {ORDER.filter((src) => found.some((m) => m.src === src)).map((src) => (
            <div key={src} className="pb-1">
              <h3 className="px-1 pt-1.5 text-[15.5px] text-muted">
                {GROUP[src]} <span className="nums">{found.filter((m) => m.src === src).length}</span>
              </h3>
              <ul>
                {found
                  .filter((m) => m.src === src)
                  .map((m) => (
                    <li key={m.key}>
                      <button type="button" onClick={() => onModel(m.key)} className={cx("flex w-full items-baseline gap-2 rounded-md px-1.5 py-1 text-left hover:bg-raised", FOCUS)}>
                        <span className="min-w-0 flex-1 truncate text-[16px] text-ink">{m.name || m.id}</span>
                        <span className="nums shrink-0 text-[15.5px] text-muted">{m.beads}</span>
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
        <p className="text-[15.5px] leading-relaxed text-muted">Your files stay in this browser. Only what you ask PubChem leaves it: a name or SMILES you type, or a log P you look up.</p>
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
