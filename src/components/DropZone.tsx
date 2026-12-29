/** A place to drop files, or to click and choose them. It lights up while files are held over the page. */
import { Search, Upload } from "lucide-react";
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
  /** large for an empty page, strip above work that is open, side for the sidebar */
  size: "large" | "strip" | "side";
  title: string;
  hint: string;
  /** files are being dragged over the page right now */
  isHeld: boolean;
  busy?: boolean;
  onChoose: () => void;
}) {
  const says = isHeld ? "Let go to add them" : busy ? "Reading\u2026" : title;
  return (
    <button
      type="button"
      onClick={onChoose}
      data-held={isHeld}
      className={cx(
        "group block w-full rounded-xl border border-dashed text-center transition-all",
        FOCUS,
        isHeld ? "border-accent bg-accent/10 ring-2 ring-accent/25" : "border-line bg-paper hover:border-accent/60 hover:bg-accent/[0.03]",
        size === "large" && "card flex flex-1 flex-col items-center justify-center px-6 py-7",
        size === "strip" && "card px-4 py-3 text-left",
        size === "side" && "rounded-lg px-3 py-2.5",
      )}
    >
      {size === "large" ? (
        <>
          <span className="inline-grid size-11 place-items-center rounded-xl bg-accent/10 text-accent transition-transform group-hover:scale-105">
            <Upload className="size-5" />
          </span>
          <span className="mt-3 block text-[16px] font-semibold leading-snug text-ink">{says}</span>
          <span className="mx-auto mt-1 block max-w-[400px] text-[13px] leading-relaxed text-muted">{hint}</span>
          <span className="mt-4 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[13px] font-medium text-on-accent shadow-sm transition-colors group-hover:brightness-95">
            Choose files
          </span>
        </>
      ) : size === "strip" ? (
        <span className="flex items-center gap-3">
          <span className="inline-grid size-8 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
            <Upload className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold text-ink">{says}</span>
            <span className="block text-[12px] leading-snug text-muted">{hint}</span>
          </span>
        </span>
      ) : (
        <>
          <Upload className="mx-auto size-4 text-accent" />
          <span className="mt-1 block text-[13px] font-semibold leading-snug text-ink">{says}</span>
          <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{hint}</span>
        </>
      )}
    </button>
  );
}

/** A molecule without a file: its name or its SMILES string goes to PubChem, the 3D structure comes back. */
export function NameBox({ size, busy, onLookup, seed }: { size: "large" | "side"; busy: boolean; onLookup: (query: string) => void; /** a line pasted on the page: shown here, not sent */ seed?: { text: string; n: number } | null }) {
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
    <form onSubmit={send} className={cx(size === "large" && "card rounded-xl border border-line bg-paper p-3.5")}>
      <label htmlFor={id} className={cx("block font-semibold text-ink", size === "large" ? "text-[13px]" : "text-[12px] uppercase tracking-wider text-muted")}>
        {size === "large" ? "Or type a name / SMILES" : "Name or SMILES"}
      </label>
      <div className={cx("mt-1.5 flex gap-2", size === "side" && "flex-col gap-1.5")}>
        <span className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            id={id}
            ref={field}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={size === "large" ? "ibuprofen, or CC(C)Cc1ccc(cc1)C(C)C(=O)O" : "ibuprofen, CCO"}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            className={cx("w-full rounded-lg border border-line bg-canvas pl-8 pr-2.5 font-mono text-ink placeholder:font-sans placeholder:text-muted", FOCUS, size === "large" ? "h-9 text-[13px]" : "h-8 text-[12.5px]")}
          />
        </span>
        <button
          type="submit"
          disabled={busy || !typed.trim()}
          className={cx("shrink-0 rounded-lg bg-accent px-3.5 font-medium text-on-accent shadow-sm transition-colors hover:brightness-95 disabled:opacity-40", FOCUS, size === "large" ? "h-9 text-[13px]" : "h-8 text-[12.5px]")}
        >
          {busy ? "Looking up\u2026" : "Build beads"}
        </button>
      </div>
      <p className={cx("mt-1.5 leading-snug text-muted", size === "large" ? "text-[12px]" : "text-[11.5px]")}>
        Fetches 3D coordinates from PubChem. Everything else stays local.
      </p>
    </form>
  );
}
