/** The molecule in the niche of the back bar on the first screen: in 3D or as a drawing, with the way into its model. */
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { explainType } from "../lib/guide";
import { moleculeToScene } from "../lib/moleculeScene";
import { analyzeFile } from "../worker/client";
import { BackBar } from "./BackBar";
import { SceneView } from "./SceneView";
import { Structure } from "./Structure";
import { cx, FOCUS } from "./ui";

/** A bead type in a few words: its size, its kind and how polar it is. */
export function typeLine(type: string): string {
  const { size, family, level } = explainType(type);
  return `${type}: ${size.name.toLowerCase()} bead of about ${size.atoms} heavy atoms, ${family.name.toLowerCase()}, ${level.words.replace(/\.$/, "")}`;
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
  onOpen,
}: {
  file: string;
  name: string;
  busy: boolean;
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
      className={cx("h-10 px-3 text-[16px] transition-colors", FOCUS, mode === value ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink")}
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
    <figure className="flex h-full flex-col">
      {/* the niche of the back bar: round at the top, with the shelves behind the molecule */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-t-[999px] border border-accent bg-canvas">
        {mode === "3d" && scene3d ? (
          <div className={cx("flex flex-1 flex-col transition-opacity duration-200", loading && "opacity-60")}>
            <SceneView scene={scene3d} dark={true} stage="dark" compact autoRotate bothWays initialMix={0.72} behind={<BackBar />} />
          </div>
        ) : (
          <div className={cx("flex min-h-[400px] flex-1 items-center px-8 pb-4 pt-16 transition-opacity duration-200", loading && "opacity-60")}>
            {molecule && mode === "2d" ? (
              <div className="mx-auto w-full max-w-[440px]">
                <Structure molecule={molecule} dark={true} appear selected={selected} onSelect={setSelected} />
              </div>
            ) : (
              waiting
            )}
          </div>
        )}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-t-0 border-accent bg-side px-4 py-2.5 text-[16px]">
        <span className="min-w-0 text-ink">
          <span className="xl:sr-only">{name}: </span>
          {molecule ? (selected !== null && mode === "2d" ? typeLine(molecule.beads[selected].type) : previewLine(molecule)) : "\u2026"}
        </span>
        <span className="flex items-center gap-3">
          <span role="group" aria-label="Preview mode" className="inline-flex border border-line">
            {toggle("3d", "3D")}
            {toggle("2d", "2D")}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={onOpen}
            className={cx("inline-flex h-10 shrink-0 items-center gap-1.5 border border-accent px-3.5 text-[16px] font-semibold text-accent transition-colors hover:bg-accent hover:text-on-accent disabled:opacity-40", FOCUS)}
          >
            Open the model <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </span>
      </figcaption>
    </figure>
  );
}
