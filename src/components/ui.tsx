import { ChevronDown } from "lucide-react";
import { useCallback, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-paper";

/** A list of definitions: hairlines between the entries, and none around them, because the section has its own rule. */
export const TERMS = "divide-y divide-line text-[16px] leading-[1.5] text-ink [&>*:first-child]:pt-0 [&>*:last-child]:pb-0";

/** A link in running text, and a button that reads as one. */
export const LINK = cx("text-accent underline decoration-1 underline-offset-2 hover:text-ink", FOCUS);

/** A table as a journal sets it: a thick rule on top, a thin one under the head and one at the end, nothing between the rows. */
export const TABLE = "w-full border-collapse border-b border-t-2 border-b-ink border-t-ink text-left text-[16px] leading-snug text-ink";
/** The same rules around a list, for what a phone shows in place of a table. */
export const LIST = "border-b border-t-2 border-b-ink border-t-ink text-[16px] leading-snug text-ink";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "accent" | "plain" | "quiet";
  size?: "sm" | "md";
  icon?: ReactNode;
};

export function Button({ variant = "plain", size = "md", icon, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-40",
        FOCUS,
        size === "sm" ? "h-8 px-3 text-[16px]" : "h-9 px-3.5 text-[16px]",
        variant === "primary" && "bg-accent text-on-accent hover:opacity-90",
        variant === "accent" && "bg-accent text-on-accent hover:opacity-90",
        variant === "plain" && "border border-line bg-paper text-ink hover:bg-raised",
        variant === "quiet" && "text-muted hover:bg-raised hover:text-ink",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("inline-grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-ink", FOCUS, className)} {...rest}>
      {children}
    </button>
  );
}

/** A panel with a heading; the heading is a real heading, not a label in capitals. */
export function Panel({ title, action, className, children }: { title?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cx("card rounded-xl border border-line bg-paper", className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Long words that a phone folds away behind a line to tap; from sm they simply stand there. */
export function PhoneFold({ label, className, inner, children }: { label: string; className?: string; inner?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cx("flex min-h-11 w-full items-center justify-between gap-3 text-left text-[16px] font-semibold text-accent sm:hidden", FOCUS)}>
        {label}
        <ChevronDown className={cx("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      <div className={cx(!open && "max-sm:hidden", inner)}>{children}</div>
    </div>
  );
}

/**
 * A section of a page: its heading stands in the margin of a wide page, its content beside it. With `fold` a phone
 * shows the heading alone, as a line to tap.
 */
export function Part({ id, title, aside, fold = false, children }: { id: string; title: string; aside?: ReactNode; fold?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!fold);
  return (
    <section aria-labelledby={id} className={cx("grid grid-cols-[minmax(0,1fr)] gap-x-10 border-t border-ink sm:gap-y-4 sm:py-8 xl:grid-cols-[11.5rem_minmax(0,1fr)]", fold ? cx("gap-y-2", open ? "pb-6 pt-2" : "py-2") : "gap-y-4 py-6")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 xl:block">
        <h2 id={id} className={cx("font-display text-[26px] leading-tight text-ink sm:text-[28px]", fold && "max-sm:w-full")}>
          {fold && (
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cx("flex min-h-11 w-full items-center justify-between gap-3 text-left sm:hidden", FOCUS)}>
              {title}
              <ChevronDown className={cx("size-5 shrink-0 text-accent transition-transform", open && "rotate-180")} aria-hidden="true" />
            </button>
          )}
          <span className={cx(fold && "max-sm:hidden")}>{title}</span>
        </h2>
        {aside}
      </div>
      <div className={cx("min-w-0", !open && "max-sm:hidden")}>{children}</div>
    </section>
  );
}

/** The frame of a page to read: white, with its title and one sentence on what is in it. */
export function Page({ title, lede, nav, children }: { title: string; lede: ReactNode; nav?: ReactNode; children: ReactNode }) {
  return (
    <div className="w-full bg-paper">
      <div className="mx-auto page-width px-4 sm:px-5">
        {nav}
        <header className="pb-6 pt-6 sm:pb-8 sm:pt-8">
          <h1 className="font-display text-[32px] leading-[1.15] text-ink sm:text-[36px]">{title}</h1>
          <p className="mt-2.5 max-w-[72ch] text-[18px] leading-[1.5] text-ink">{lede}</p>
        </header>
        {children}
      </div>
    </div>
  );
}

/** A molecular formula with the numbers set low, so C18H24O2 cannot be read as C18H2402. */
export function Formula({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cx("font-mono text-[17px] text-muted", className)}>
      {text.split(/(\d+)/).map((part, i) =>
        /^\d+$/.test(part) ? (
          <sub key={i} className="text-[16px]">
            {part}
          </sub>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </span>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "accent" | "warn" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[16px] font-medium leading-none",
        tone === "accent" && "border-accent/35 bg-accent/10 text-accent",
        tone === "warn" && "border-warn/35 bg-warn/10 text-warn",
        tone === "plain" && "border-line bg-side text-muted",
      )}
    >
      {children}
    </span>
  );
}

const SUPERSCRIPT: Record<string, string> = { "0": "\u2070", "1": "\u00b9", "2": "\u00b2", "3": "\u00b3", "4": "\u2074", "5": "\u2075", "6": "\u2076", "7": "\u2077", "8": "\u2078", "9": "\u2079", "-": "\u207b", "+": "" };

/** A count a person can read: 1430, or 2.2 x 10^4 with the power raised. */
export function manyWays(n: number): string {
  if (!Number.isFinite(n) || n < 0) throw new Error(`a count cannot be ${n}`);
  if (n < 10000) return `${Math.round(n)}`;
  const power = Math.floor(Math.log10(n));
  const raised = [...String(power)].map((c) => SUPERSCRIPT[c] ?? c).join("");
  return `${(n / 10 ** power).toFixed(1)} \u00d7 10${raised}`;
}

/** True for a press that should stay in the page; a press with a key held, or another button, opens the link as any other. */
export const staysHere = (e: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): boolean => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** A link to a screen of the page: it can be copied and opened in a new tab, and a plain press changes the screen without loading. */
export function PageLink({ href, onGo, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; onGo: () => void }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (!staysHere(e)) return;
        e.preventDefault();
        onGo();
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/** Copies text and says how it went for a moment: a browser may refuse, and then the page must not claim it was copied. */
export function useCopy(): ["idle" | "copied" | "failed", (text: string) => Promise<void>] {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const copy = useCallback(async (text: string) => {
    let now: "copied" | "failed" = "copied";
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      console.warn("Barback could not copy:", e);
      now = "failed";
    }
    setState(now);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2400);
  }, []);
  return [state, copy];
}
