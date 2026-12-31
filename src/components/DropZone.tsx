/** Minimalist drop zone and inline Name/SMILES input. */
import { ArrowRight, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { cx, FOCUS } from "./ui";

export function DropZone({
  size,
  title,
  hint,
  isHeld,
  busy = false,
  onChoose,
}: {
  size: "large" | "dock" | "strip" | "side";
  title: string;
  hint: string;
  isHeld: boolean;
  busy?: boolean;
  onChoose: () => void;
}) {
  const says = isHeld ? "Drop files to open" : busy ? "Reading\u2026" : title;
  return (
    <button
      type="button"
      onClick={onChoose}
      data-held={isHeld}
      className={cx(
        "group block w-full transition-colors",
        FOCUS,
        size === "dock"
          ? cx("rounded-none border-0 bg-transparent px-4 py-4 text-left hover:bg-side/70", isHeld && "bg-accent/5")
          : cx("rounded-lg border border-dashed", isHeld ? "border-accent bg-accent/5" : "border-ink/20 bg-paper hover:border-ink/45 hover:bg-side/60"),
        size === "large" && "card flex flex-1 flex-col items-center justify-center px-6 py-9 text-center",
        size === "strip" && "rounded-lg px-4 py-3 text-left",
        size === "side" && "rounded-lg px-3 py-2.5 text-center",
      )}
    >
      {size === "large" ? (
        <>
          <span className="inline-grid size-9 place-items-center rounded-md border border-line bg-paper text-muted transition-colors group-hover:text-ink">
            <Upload className="size-4" aria-hidden="true" />
          </span>
          <span className="mt-3 block text-[18px] font-semibold text-ink">{says}</span>
          <span className="mt-1 block font-mono text-[16px] text-muted">{hint}</span>
          <span className="mt-4 inline-flex h-8 items-center rounded-md bg-ink px-3.5 text-[16px] font-medium text-paper transition-opacity group-hover:opacity-90">
            Choose file
          </span>
        </>
      ) : size === "dock" ? (
        <span className="flex items-center gap-3.5 text-left">
          <span className="inline-grid size-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
            <Upload className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-[15px] font-semibold tracking-[-0.01em] text-ink">{says}</span>
            <span className="mt-0.5 block text-balance font-mono text-[12px] text-muted">{hint}</span>
          </span>
          <span className="hidden h-8 shrink-0 items-center rounded-md bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-opacity group-hover:opacity-90 sm:inline-flex">
            Browse
          </span>
        </span>
      ) : size === "strip" ? (
        <span className="flex items-center gap-3">
          <Upload className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-[17px] font-semibold text-ink">{says}</span>
            <span className="block font-mono text-[16px] text-muted">{hint}</span>
          </span>
        </span>
      ) : (
        <>
          <Upload className="mx-auto size-4 text-muted" aria-hidden="true" />
          <span className="mt-1 block text-[16px] font-semibold text-ink">{says}</span>
          <span className="mt-0.5 block text-[16px] text-muted">{hint}</span>
        </>
      )}
    </button>
  );
}

/** Compact unified Name/SMILES search bar. */
export function NameBox({ size, busy, onLookup, seed, embedded = false }: { size: "large" | "side"; busy: boolean; onLookup: (query: string) => void; seed?: { text: string; n: number } | null; embedded?: boolean }) {
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!seed) return;
    setTyped(seed.text);
    field.current?.focus();
  }, [seed]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim() && !busy) onLookup(typed.trim());
  };
  const id = `name-box-${size}`;
  return (
    <form onSubmit={send}>
      <label htmlFor={id} className="sr-only">
        Molecule name or SMILES
      </label>
      <div
        className={cx(
          "flex items-center gap-1.5 bg-paper transition-colors",
          embedded
            ? "rounded-none border-0 px-3 py-2 focus-within:bg-side/40"
            : "rounded-lg border border-line p-1 focus-within:border-ink/50 focus-within:ring-2 focus-within:ring-ink/[0.08]",
        )}
      >
        <Search className="ml-2 size-4 shrink-0 text-muted" aria-hidden="true" />
        <input
          id={id}
          ref={field}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={size === "large" ? "Name or SMILES (e.g. ATP)" : "Name or SMILES"}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          className="h-9 min-w-0 flex-1 bg-transparent px-1 font-mono text-[14px] text-ink placeholder:font-sans placeholder:text-muted focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !typed.trim()}
          className={cx(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-ink px-3 text-[13px] font-medium text-paper transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:bg-side disabled:text-muted disabled:opacity-100",
            FOCUS,
          )}
        >
          {busy ? "…" : (
            <>
              Map <ArrowRight className="size-3.5" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
