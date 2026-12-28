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
        "group block w-full rounded-xl border-2 border-dashed text-center transition-colors",
        FOCUS,
        isHeld ? "border-accent bg-accent/10" : "border-line bg-side hover:border-accent hover:bg-raised",
        size === "large" && "flex flex-col items-center justify-center px-6 py-8",
        size === "strip" && "px-4 py-3 text-left",
        size === "side" && "rounded-lg px-3 py-3",
      )}
    >
      {size === "large" ? (
        <>
          <Upload className="mx-auto size-7 text-accent" />
          <span className="mt-3 block text-[22px] font-semibold leading-snug text-ink">{says}</span>
          <span className="mx-auto mt-1.5 block max-w-[520px] text-[16.5px] leading-relaxed text-muted">{hint}</span>
          <span className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[17px] font-medium text-on-accent group-hover:brightness-95">Choose files</span>
        </>
      ) : size === "strip" ? (
        <span className="flex items-center gap-3">
          <Upload className="size-5 shrink-0 text-accent" />
          <span className="min-w-0">
            <span className="block text-[17px] font-semibold text-ink">{says}</span>
            <span className="block text-[15.5px] leading-snug text-muted">{hint}</span>
          </span>
        </span>
      ) : (
        <>
          <Upload className="mx-auto size-4 text-accent" />
          <span className="mt-1.5 block text-[16px] font-semibold leading-snug text-ink">{says}</span>
          <span className="mt-0.5 block text-[15.5px] leading-snug text-muted">{hint}</span>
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
    <form onSubmit={send}>
      <label htmlFor={id} className={cx("block font-semibold text-ink", size === "large" ? "text-[17px]" : "text-[16px]")}>
        {size === "large" ? "No file? Type a name or paste a SMILES" : "Or a name or a SMILES"}
      </label>
      <div className={cx("mt-1.5 flex gap-2", size === "side" && "flex-col")}>
        <span className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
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
            className={cx("w-full rounded-lg border border-line bg-paper pl-9 pr-3 text-ink placeholder:text-muted", FOCUS, size === "large" ? "h-11 text-[17px]" : "h-10 text-[16px]")}
          />
        </span>
        <button
          type="submit"
          disabled={busy || !typed.trim()}
          className={cx("shrink-0 rounded-lg bg-accent px-4 font-medium text-on-accent hover:brightness-95 disabled:opacity-40", FOCUS, size === "large" ? "h-11 text-[17px]" : "h-10 text-[16px]")}
        >
          {busy ? "Looking it up\u2026" : "Build its beads"}
        </button>
      </div>
      <p className={cx("mt-1.5 leading-snug text-muted", size === "large" ? "text-[16px]" : "text-[15.5px]")}>
        {size === "large" ? "What you type goes to PubChem, which sends back the molecule with its atoms in 3D. A structure file's text can be pasted anywhere on this page." : "It goes to PubChem, which sends the 3D structure back."}
      </p>
    </form>
  );
}
