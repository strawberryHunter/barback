/** The picture of the first screen: one molecule worked out here and now, each bead painted over its atoms. */
import { useEffect, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { analyzeFile } from "../worker/client";
import { Structure } from "./Structure";
import { cx, FOCUS } from "./ui";

/** What stands under the picture: the molecule, its heavy atoms and its beads. */
export function previewLine(name: string, m: { chem: { atoms: readonly unknown[] }; beads: readonly unknown[] }): string {
  const atoms = m.chem.atoms.length;
  const beads = m.beads.length;
  return `${name}: ${atoms} heavy atom${atoms === 1 ? "" : "s"} in ${beads} bead${beads === 1 ? "" : "s"}`;
}

export function Preview({ file, name, dark, busy, onOpen }: { file: string; name: string; dark: boolean; busy: boolean; onOpen: () => void }) {
  const [molecule, setMolecule] = useState<MoleculeResult | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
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
    <figure className="flex h-full flex-col rounded-xl border border-line px-4 py-3">
      <div className="flex min-h-[220px] flex-1 items-center">
        {molecule ? (
          <div className="mx-auto w-full max-w-[480px]">
            <Structure molecule={molecule} dark={dark} appear />
          </div>
        ) : (
          <p role={trouble ? "alert" : "status"} className={cx("w-full text-center text-[17px]", trouble ? "text-warn" : "text-muted")}>
            {trouble ? `The picture could not be made: ${trouble}` : `Working out ${name}\u2026`}
          </p>
        )}
      </div>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[17px]">
        <span className="text-ink">
          {molecule ? <span className="font-semibold">{previewLine(name, molecule)}</span> : name}
          <span className="text-muted">. A coloured stroke is one bead, with its type beside it.</span>
        </span>
        <button type="button" disabled={busy} onClick={onOpen} className={cx("text-accent underline underline-offset-2 disabled:opacity-40", FOCUS)}>
          Open it
        </button>
      </figcaption>
    </figure>
  );
}
