import { Lock, Monitor, Moon, Sun, Upload } from "lucide-react";
import type { ThemeMode } from "../theme";
import { Button, IconButton } from "./ui";

const NEXT: Record<ThemeMode, ThemeMode> = { system: "light", light: "dark", dark: "system" };

export function Logo() {
  return (
    <span className="grid size-8 place-items-center rounded-[10px] bg-gradient-to-br from-accent to-accent2 shadow-sm shadow-accent/30">
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="white" strokeWidth={2} strokeLinecap="round">
        <circle cx="8" cy="8" r="3.4" />
        <circle cx="16.4" cy="15.2" r="4.2" />
        <path d="M10.4 10.4 13.4 12.6" />
      </svg>
    </span>
  );
}

export function TopBar({ theme, onTheme, onFiles, onHome, busy }: { theme: ThemeMode; onTheme: (mode: ThemeMode) => void; onFiles: () => void; onHome: () => void; busy?: boolean }) {
  const ThemeIcon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/75 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-4">
        <button type="button" onClick={onHome} className="flex items-center gap-2.5" aria-label="BeadLens start page">
          <Logo />
          <span className="text-[15px] font-semibold tracking-tight text-ink">BeadLens</span>
          <span title={`Version ${__APP_VERSION__}`} className="whitespace-nowrap rounded-full border border-line px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider text-muted">
            v{__APP_VERSION__.split(".").slice(0, 2).join(".")}
          </span>
        </button>
        <div className="flex-1" />
        {busy && <span className="text-[12px] text-muted">working…</span>}
        <span className="hidden items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[12px] text-muted md:inline-flex" title="Your file is read by your browser. Nothing is uploaded.">
          <Lock className="size-3" /> Runs locally · nothing uploaded
        </span>
        <IconButton label={`Theme: ${theme}`} onClick={() => onTheme(NEXT[theme])}>
          <ThemeIcon className="size-4" />
        </IconButton>
        <Button variant="primary" size="sm" icon={<Upload className="size-3.5" />} onClick={onFiles}>
          <span className="hidden sm:inline">Open a file</span>
        </Button>
      </div>
    </header>
  );
}
