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
  size: "large" | "strip" | "side";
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
        "group block w-full rounded-2xl border border-dashed text-center transition-all",
        FOCUS,
        isHeld ? "border-accent bg-accent/10 ring-2 ring-accent/25" : "border-line bg-paper hover:border-accent/60 hover:bg-accent/[0.025]",
        size === "large" && "card flex flex-1 flex-col items-center justify-center px-6 py-8",
        size === "strip" && "card rounded-xl px-4 py-3 text-left",
        size === "side" && "rounded-lg px-3 py-2.5",
      )}
    >
      {size === "large" ? (
        <>
          <span className="inline-grid size-11 place-items-center rounded-2xl bg-accent/10 text-accent transition-transform duration-200 group-hover:-translate-y-0.5">
            <Upload className="size-5" />
          </span>
          <span className="mt-3.5 block text-[15px] font-semibold tracking-[-0.015em] text-ink">{says}</span>
          <span className="mt-1.5 block font-mono text-[11.5px] tracking-tight text-muted">{hint}</span>
          <span className="mt-5 inline-flex h-9 items-center rounded-lg bg-ink px-4 text-[13px] font-medium text-paper shadow-sm transition-opacity group-hover:opacity-90">
            Choose file
          </span>
        </>
      ) : size === "strip" ? (
        <span className="flex items-center gap-3">
          <span className="inline-grid size-8 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
            <Upload className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold text-ink">{says}</span>
            <span className="block font-mono text-[11.5px] text-muted">{hint}</span>
          </span>
        </span>
      ) : (
        <>
          <Upload className="mx-auto size-4 text-accent" />
          <span className="mt-1 block text-[13px] font-semibold text-ink">{says}</span>
          <span className="mt-0.5 block text-[11.5px] text-muted">{hint}</span>
        </>
      )}
    </button>
  );
}

/** Compact unified Name/SMILES search bar. */
export function NameBox({ size, busy, onLookup, seed }: { size: "large" | "side"; busy: boolean; onLookup: (query: string) => void; seed?: { text: string; n: number } | null }) {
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
      <div className={cx("card flex items-center gap-1.5 rounded-xl border border-line bg-paper p-1.5 transition-colors focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/15")}>
        <Search className="ml-2 size-4 shrink-0 text-muted" aria-hidden="true" />
        <input
          id={id}
          ref={field}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={size === "large" ? "Or type a name / SMILES (e.g. caffeine)" : "Name or SMILES"}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          className="h-8 min-w-0 flex-1 bg-transparent px-1 font-mono text-[13px] text-ink placeholder:font-sans placeholder:text-muted focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !typed.trim()}
          className={cx("inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-accent px-3 text-[12.5px] font-medium text-on-accent transition-opacity hover:opacity-90 disabled:opacity-35", FOCUS)}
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
