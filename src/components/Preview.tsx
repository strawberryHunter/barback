/** Live preview card on the landing page with interactive 2D Map and 3D Beads toggle. */
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { explainType } from "../lib/guide";
import { moleculeToScene } from "../lib/moleculeScene";
import { analyzeFile } from "../worker/client";
import { SceneView } from "./SceneView";
import { Structure } from "./Structure";
import { cx, FOCUS } from "./ui";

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
  const [mode, setMode] = useState<"2d" | "3d">("3d");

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

  const scene3d = useMemo(() => (molecule ? moleculeToScene(molecule) : null), [molecule]);

  return (
    <figure className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-paper">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13px] font-semibold text-ink">{name}</span>
          {molecule && (
            <span className="nums hidden font-mono text-[11.5px] text-muted sm:inline">
              {molecule.chem.atoms.length} atoms → {molecule.beads.length} beads
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {scene3d && (
            <div role="group" aria-label="Preview mode" className="inline-flex rounded-md border border-line bg-side p-0.5">
              <button
                type="button"
                aria-pressed={mode === "3d"}
                onClick={() => setMode("3d")}
                className={cx("rounded px-2 py-0.5 text-[11.5px] font-medium transition-colors", FOCUS, mode === "3d" ? "bg-paper text-ink" : "text-muted hover:text-ink")}
              >
                3D
              </button>
              <button
                type="button"
                aria-pressed={mode === "2d"}
                onClick={() => setMode("2d")}
                className={cx("rounded px-2 py-0.5 text-[11.5px] font-medium transition-colors", FOCUS, mode === "2d" ? "bg-paper text-ink" : "text-muted hover:text-ink")}
              >
                2D
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onOpen}
            className={cx("inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[12px] font-medium text-accent transition-colors hover:underline hover:underline-offset-2 disabled:opacity-40", FOCUS)}
          >
            Open <ArrowRight className="size-3" />
          </button>
        </div>
      </div>

      {mode === "3d" && scene3d ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          <SceneView scene={scene3d} dark={dark} compact autoRotate initialMix={0.72} />
        </div>
      ) : mode === "3d" && !molecule ? (
        <div className="flex min-h-[290px] flex-1 items-center justify-center px-4 py-3">
          <p role={trouble ? "alert" : "status"} className={cx("text-center text-[13px]", trouble ? "text-warn" : "text-muted")}>
            {trouble ? `Preview unavailable: ${trouble}` : `Loading ${name}\u2026`}
          </p>
        </div>
      ) : (
        <>
          <div className="flex min-h-[250px] flex-1 items-center px-4 py-3">
            {molecule ? (
              <div className="mx-auto w-full max-w-[460px]">
                <Structure molecule={molecule} dark={dark} appear selected={selected} onSelect={setSelected} />
              </div>
            ) : (
              <p role={trouble ? "alert" : "status"} className={cx("w-full text-center text-[13px]", trouble ? "text-warn" : "text-muted")}>
                {trouble ? `Preview unavailable: ${trouble}` : `Loading ${name}\u2026`}
              </p>
            )}
          </div>
          <figcaption className="truncate border-t border-line bg-side/50 px-4 py-2 text-[12px] text-muted">
            {molecule && selected !== null ? (
              <span className="text-ink">{typeLine(molecule.beads[selected].type)}</span>
            ) : molecule ? (
              <>
                <span className="font-medium text-ink">{previewLine(name, molecule)}</span>
                <span> · click a bead to inspect</span>
              </>
            ) : (
              name
            )}
          </figcaption>
        </>
      )}
    </figure>
  );
}
