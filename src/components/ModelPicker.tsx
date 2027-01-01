/** Command-K spotlight modal for searching and opening all published Martini 3 models. */
import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogueEntry, SourceKey } from "../lib/library";
import { cx, FOCUS } from "./ui";

const GROUP: Record<SourceKey, string> = {
  sm: "Small molecules",
  met: "Metabolites",
  sol: "Solvents",
  lip: "Ionizable lipids",
  ste: "Steroid hormones",
  aa: "Amino acids (Gly-X-Gly)",
};
const ORDER: SourceKey[] = ["sm", "met", "sol", "lip", "ste", "aa"];

export function ModelPicker({
  open,
  models,
  onClose,
  onPick,
}: {
  open: boolean;
  models: CatalogueEntry[];
  onClose: () => void;
  onPick: (key: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SourceKey | "all">("all");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCategory("all");
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (category !== "all" && m.src !== category) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q);
    });
  }, [models, query, category]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Search published Martini 3 models">
      <button type="button" aria-label="Close model picker" onClick={onClose} className="fixed inset-0 bg-ink/40 backdrop-blur-[2px]" />
      <div className="relative flex max-h-[76vh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${models.length || ""} published Martini 3 models…`}
            className="min-w-0 flex-1 bg-transparent text-[17px] text-ink placeholder:text-muted focus:outline-none"
          />
          <kbd className="hidden rounded border border-line bg-side px-1.5 py-0.5 font-mono text-[16px] text-muted sm:inline">ESC</kbd>
          <button type="button" aria-label="Close" onClick={onClose} className={cx("grid size-7 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink", FOCUS)}>
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-line/70 bg-side/40 px-4 py-2">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={cx("rounded-full px-2.5 py-1 text-[16px] font-medium transition-colors", FOCUS, category === "all" ? "bg-accent text-on-accent" : "text-muted hover:bg-raised hover:text-ink")}
          >
            All <span className="nums ml-0.5 opacity-70">{models.length}</span>
          </button>
          {ORDER.map((src) => {
            const count = models.filter((m) => m.src === src).length;
            if (!count) return null;
            return (
              <button
                key={src}
                type="button"
                onClick={() => setCategory(src)}
                className={cx("rounded-full px-2.5 py-1 text-[16px] font-medium transition-colors", FOCUS, category === src ? "bg-accent text-on-accent" : "text-muted hover:bg-raised hover:text-ink")}
              >
                {GROUP[src]} <span className="nums ml-0.5 opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {found.length === 0 ? (
            <p className="py-10 text-center text-[16px] text-muted">{models.length === 0 ? "Loading published models…" : "No models match your search."}</p>
          ) : (
            <ul className="grid gap-1 sm:grid-cols-2">
              {found.map((m) => (
                <li key={m.key}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(m.key);
                      onClose();
                    }}
                    className={cx("flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-raised", FOCUS)}
                  >
                    <span className="min-w-0 truncate text-[16px] font-medium text-ink">{m.name || m.id}</span>
                    <span className="nums shrink-0 rounded-md bg-side px-1.5 py-0.5 font-mono text-[16px] text-muted">{m.beads} beads</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
