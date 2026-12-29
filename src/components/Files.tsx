/** The files Barback wrote: one at a time, to read or to take. */
import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import type { Files as Written } from "../lib/analyze";
import { cx, FOCUS } from "./ui";

const TABS: { key: keyof Written; name: string; what: string }[] = [
  { key: "itp", name: "topology.itp", what: "the coarse-grained molecule for GROMACS: beads, bonds, constraints and virtual sites" },
  { key: "ndx", name: "mapping.ndx", what: "which atoms belong to which bead, as index groups" },
  { key: "map", name: "mapping.map", what: "the same mapping in the .map format of backward and cgbuilder" },
  { key: "gro", name: "beads.gro", what: "the beads where the mapping puts them, in nanometre" },
];

export function FileViewer({ files, stem, onDownload }: { files: Written; stem: string; onDownload: (name: string, text: string) => void }) {
  const [open, setOpen] = useState<keyof Written>("itp");
  const [copied, setCopied] = useState(false);
  const current = TABS.find((t) => t.key === open)!;
  const text = files[open];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (error) {
      console.warn("the file could not be copied:", error);
      onDownload(`${stem}_${current.name}`, text);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-1 border-b border-line px-2 py-1.5" role="tablist" aria-label="Files Barback wrote">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={open === tab.key}
            onClick={() => setOpen(tab.key)}
            className={cx("rounded-md px-2 py-1 text-[12.5px]", FOCUS, open === tab.key ? "bg-raised text-ink" : "text-muted hover:text-ink")}
          >
            {tab.name}
          </button>
        ))}
      </div>
      <p className="px-4 pt-2 text-[12px] text-muted">{current.what}</p>
      <pre className="mx-3 mt-2 max-h-72 overflow-auto rounded-lg border border-line/70 bg-canvas p-3 font-mono text-[12px] leading-[1.5] text-ink">{text}</pre>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button type="button" onClick={() => void copy()} className={cx("inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] text-ink hover:bg-raised", FOCUS)}>
          {copied ? <Check className="size-3.5 text-accent" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" onClick={() => onDownload(`${stem}_${current.name}`, text)} className={cx("inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] text-ink hover:bg-raised", FOCUS)}>
          <Download className="size-3.5" /> Download this file
        </button>
      </div>
    </div>
  );
}
