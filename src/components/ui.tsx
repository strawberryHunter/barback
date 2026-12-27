import type { ButtonHTMLAttributes, ReactNode } from "react";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
};

export function Button({ variant = "secondary", size = "md", icon, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-all",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-40",
        size === "sm" ? "h-8 px-2.5 text-[13px]" : size === "lg" ? "h-11 px-5 text-[15px]" : "h-9 px-3.5 text-sm",
        variant === "primary" && "bg-accent text-white shadow-sm shadow-accent/30 hover:brightness-110",
        variant === "secondary" && "border border-line bg-surface text-ink hover:border-muted/40 hover:bg-raised",
        variant === "ghost" && "text-muted hover:bg-raised hover:text-ink",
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
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "inline-grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-2xl border border-line bg-surface shadow-soft", className)}>{children}</div>;
}

/** A short piece of text above a number, as in the strip of results. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="px-4 py-3" title={hint}>
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</div>
      <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-ink">{value}</div>
    </div>
  );
}

/** A molecular formula with the numbers set low, so C18H24O2 cannot be read as C18H2402. */
export function Formula({ text }: { text: string }) {
  return (
    <span className="font-mono text-[13px] text-muted">
      {text.split(/(\d+)/).map((part, i) =>
        /^\d+$/.test(part) ? (
          <sub key={i} className="text-[10px]">
            {part}
          </sub>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </span>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "ok" | "warn" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-px text-[11.5px] font-medium",
        tone === "ok" && "border-ok/30 bg-ok/10 text-ok",
        tone === "warn" && "border-warn/30 bg-warn/10 text-warn",
        tone === "plain" && "border-line text-muted",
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
