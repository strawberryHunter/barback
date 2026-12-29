/** The picture of the first screen: one molecule worked out here and now, each bead painted over its atoms. */
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { explainType } from "../lib/guide";
import { analyzeFile } from "../worker/client";
import { Structure } from "./Structure";
import { cx, FOCUS, Pill } from "./ui";

/** A bead type in a few words: its size, its kind and how polar it is. */
export function typeLine(type: string): string {
  const { size, family, level } = explainType(type);
  return `${type}: ${size.name.toLowerCase()} bead of about ${size.atoms} heavy atoms, ${family.name.toLowerCase()}, ${level.words.replace(/\.$/, "")}`;
}

/** What stands under the picture: the molecule, its heavy atoms and its beads. */
export function previewLine(name: string, m: { chem: { atoms: readonly unknown[] }; beads: readonly unknown[] }): string {
  const atoms = m.chem.atoms.length;
  const beads = m.beads.length;
  return `${name}: ${atoms} heavy atom${atoms === 1 ? "" : "s"} in ${beads} bead${beads === 1 ? "" : "s"}`;
}

export function Preview({ file, name, dark, busy, onOpen }: { file: string; name: string; dark: boolean; busy: boolean; onOpen: () => void }) {
  const [molecule, setMolecule] = useState<MoleculeResult | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    let gone = false;
    (async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}example/${file}`);
      if (!response.ok) throw new Error(`the example could not be read (${response.status})`);
      const analysis = await analyzeFile(await response.text(), file);
      if (!analysis.molecules.length) throw new Error("no molecule was found in the example");
      if (!gone) setMolecule(analysis.molecules[0]);
    })().catch((e: unknown) => {
      if (!gone) setTrouble(e instanceof Error ? e.message : String(e));
    });
    return () => {
      gone = true;
    };
  }, [file]);

  return (
    <figure className="card flex h-full flex-col overflow-hidden rounded-xl border border-line bg-paper">
      <div className="flex items-center justify-between gap-2 border-b border-line/80 bg-side/60 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Pill tone="accent">Live preview</Pill>
          <span className="truncate text-[13px] font-semibold text-ink">{name}</span>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onOpen}
          className={cx("inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-accent transition-colors hover:bg-accent/10 disabled:opacity-40", FOCUS)}
        >
          Open model <ArrowRight className="size-3.5" />
        </button>
      </div>
      <div className="flex min-h-[240px] flex-1 items-center px-4 py-3">
        {molecule ? (
          <div className="mx-auto w-full max-w-[480px]">
            <Structure molecule={molecule} dark={dark} appear selected={selected} onSelect={setSelected} />
          </div>
        ) : (
          <p role={trouble ? "alert" : "status"} className={cx("w-full text-center text-[13px]", trouble ? "text-warn" : "text-muted")}>
            {trouble ? `The picture could not be made: ${trouble}` : `Working out ${name}\u2026`}
          </p>
        )}
      </div>
      <figcaption className="border-t border-line/80 bg-side/40 px-4 py-2 text-[12px] leading-snug text-muted">
        {molecule ? <span className="font-medium text-ink">{previewLine(name, molecule)}</span> : <span className="font-medium text-ink">{name}</span>}
        <span> · {molecule && selected !== null ? `${typeLine(molecule.beads[selected].type)}.` : "Click any bead to inspect its Martini 3 type."}</span>
      </figcaption>
    </figure>
  );
}
