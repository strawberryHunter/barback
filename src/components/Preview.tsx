/** The figure of the first screen: an example molecule in 3D or as a drawing, its beads by type, and the way into its model. */
import { useEffect, useMemo, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { explainType } from "../lib/guide";
import { EXAMPLES } from "../lib/menu";
import { moleculeToScene } from "../lib/moleculeScene";
import { analyzeFile } from "../worker/client";
import { SceneView } from "./SceneView";
import { Structure } from "./Structure";
import { cx, FOCUS } from "./ui";

/** A bead type in a few words: its size, its kind and how polar it is. */
export function typeLine(type: string): string {
  const { size, family, level } = explainType(type);
  return `${type}: ${size.name.toLowerCase()} bead of about ${size.atoms} heavy atoms, ${family.name.toLowerCase()}. ${level.words.replace(/\.$/, "")}`;
}

/** What stands under the picture: the heavy atoms of the molecule and its beads. */
export function previewLine(m: { chem: { atoms: readonly unknown[] }; beads: readonly unknown[] }): string {
  const atoms = m.chem.atoms.length;
  const beads = m.beads.length;
  return `${atoms} heavy atom${atoms === 1 ? "" : "s"} in ${beads} bead${beads === 1 ? "" : "s"}`;
}

export function Preview({
  file,
  name,
  busy,
  dark,
  onPick,
  onOpen,
}: {
  file: string;
  name: string;
  busy: boolean;
  dark: boolean;
  onPick: (file: string) => void;
  onOpen: () => void;
}) {
  const [molecule, setMolecule] = useState<MoleculeResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<"2d" | "3d">("3d");

  useEffect(() => {
    let gone = false;
    setLoading(true);
    setTrouble(null);
    setSelected(null);
    (async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}example/${file}`);
      if (!response.ok) throw new Error(`the example could not be read (${response.status})`);
      const analysis = await analyzeFile(await response.text(), file);
      if (!analysis.molecules.length) throw new Error("no molecule was found in the example");
      if (!gone) {
        setMolecule(analysis.molecules[0]);
        setLoading(false);
      }
    })().catch((e: unknown) => {
      if (!gone) {
        setTrouble(e instanceof Error ? e.message : String(e));
        setLoading(false);
      }
    });
    return () => {
      gone = true;
    };
  }, [file]);

  const scene3d = useMemo(() => (molecule ? moleculeToScene(molecule) : null), [molecule]);

  const toggle = (value: "2d" | "3d", label: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => setMode(value)}
      className={cx("h-11 px-3 sm:h-10 text-[16px] transition-colors", FOCUS, mode === value ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink")}
    >
      {label}
    </button>
  );
  const waiting = (
    <p role={trouble ? "alert" : "status"} className={cx("w-full px-6 text-center text-[17px]", trouble ? "text-warn" : "text-muted")}>
      {trouble ? `Preview unavailable: ${trouble}` : `Loading ${name}\u2026`}
    </p>
  );

  return (
    <div className="flex flex-col">
      <div role="group" aria-label="Example molecules" className="flex flex-wrap gap-x-5 border-b border-line">
        {EXAMPLES.map((ex) => (
          <button
            key={ex.file}
            type="button"
            aria-pressed={ex.file === file}
            title={ex.what}
            onClick={() => onPick(ex.file)}
            className={cx("-mb-px h-11 whitespace-nowrap border-b-2 text-[16px] transition-colors sm:h-10", FOCUS, ex.file === file ? "border-accent font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {ex.name}
          </button>
        ))}
      </div>

      {mode === "3d" && scene3d ? (
        <div className={cx("flex-1 transition-opacity duration-200", loading && "opacity-60")}>
          <SceneView scene={scene3d} dark={dark} stage="figure" compact bothWays initialMix={0.72} marked={selected} onMark={(bead) => setSelected((was) => (was === bead ? null : bead))} />
        </div>
      ) : (
        <div className={cx("flex min-h-[320px] flex-1 items-center px-4 py-4 transition-opacity duration-200 sm:min-h-[435px] sm:px-8", loading && molecule && mode === "2d" && "opacity-60")}>
          {molecule && mode === "2d" ? (
            <div className="mx-auto w-full max-w-[440px]">
              <Structure molecule={molecule} dark={dark} appear selected={selected} onSelect={setSelected} />
            </div>
          ) : (
            waiting
          )}
        </div>
      )}

      <div className="border-t border-line pt-2.5 text-[16px]">
        {/* two lines are kept free, so that the picture does not shrink when a type is read */}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
          <span aria-live="polite" className="min-h-[2lh] min-w-0 basis-full text-muted sm:flex-1 sm:basis-64">
            {molecule ? (selected !== null ? typeLine(molecule.beads[selected].type) : `${previewLine(molecule)}. Press a type to see its bead.`) : "\u2026"}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span role="group" aria-label="Preview mode" className="inline-flex border border-line">
              {toggle("3d", "3D")}
              {toggle("2d", "2D")}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={onOpen}
              className={cx("inline-flex h-11 shrink-0 sm:h-10 items-center gap-1.5 border border-accent px-3.5 text-[16px] font-semibold text-accent transition-colors hover:bg-accent hover:text-on-accent disabled:opacity-40", FOCUS)}
            >
              Open the model
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
