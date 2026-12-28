/** A place to drop files, or to click and choose them. It lights up while files are held over the page. */
import { Upload } from "lucide-react";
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
        size === "large" && "px-6 py-10 sm:py-14",
        size === "strip" && "px-4 py-3 text-left",
        size === "side" && "rounded-lg px-3 py-3",
      )}
    >
      {size === "large" ? (
        <>
          <Upload className="mx-auto size-7 text-accent" />
          <span className="mt-3 block text-[20px] font-semibold leading-snug text-ink">{says}</span>
          <span className="mx-auto mt-1.5 block max-w-[520px] text-[15px] leading-relaxed text-muted">{hint}</span>
          <span className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[15.5px] font-medium text-on-accent group-hover:brightness-95">Choose files</span>
        </>
      ) : size === "strip" ? (
        <span className="flex items-center gap-3">
          <Upload className="size-5 shrink-0 text-accent" />
          <span className="min-w-0">
            <span className="block text-[15.5px] font-semibold text-ink">{says}</span>
            <span className="block text-[14px] leading-snug text-muted">{hint}</span>
          </span>
        </span>
      ) : (
        <>
          <Upload className="mx-auto size-4 text-accent" />
          <span className="mt-1.5 block text-[14.5px] font-semibold leading-snug text-ink">{says}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-muted">{hint}</span>
        </>
      )}
    </button>
  );
}
