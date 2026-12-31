/** Dark obsidian 3D molecular theater preview card with interactive 3D/2D mode and molecule switcher. */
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

export function Preview({
  file,
  name,
  busy,
  onOpen,
  examples,
  onSelectFile,
}: {
  file: string;
  name: string;
  dark: boolean;
  busy: boolean;
  onOpen: () => void;
  examples?: readonly { file: string; name: string }[];
  onSelectFile?: (file: string) => void;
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

  return (
    <figure className="flex h-full flex-col overflow-hidden rounded-xl bg-[#090d12] text-[#f2f5f7] shadow-[0_24px_60px_-14px_rgba(9,13,18,0.28)] ring-1 ring-ink/15 dark:ring-white/15">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0c1219] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {examples && onSelectFile ? (
            <div role="tablist" aria-label="Preview molecule" className="no-scrollbar flex min-w-0 flex-nowrap items-center gap-0.5 overflow-x-auto rounded-lg bg-white/[0.05] p-0.5 max-sm:[mask-image:linear-gradient(to_right,black_0%,black_84%,transparent_100%)]">
              {examples.map((ex) => {
                const active = ex.file === file;
                return (
                  <button
                    key={ex.file}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onSelectFile(ex.file)}
                    className={cx(
                      "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] transition-colors",
                      FOCUS,
                      active ? "bg-white/[0.14] font-medium text-[#f2f5f7]" : "text-[#c4d0db] hover:text-[#f2f5f7]",
                    )}
                  >
                    {ex.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="truncate text-[14px] font-semibold text-[#f2f5f7]">{name}</span>
          )}
          {molecule && (
            <span className="nums hidden shrink-0 font-mono text-[12px] text-[#b4c2cf] xl:inline">
              {molecule.chem.atoms.length}→{molecule.beads.length}b
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {scene3d && (
            <div role="group" aria-label="Preview mode" className="inline-flex rounded-md border border-white/10 bg-white/[0.05] p-0.5">
              <button
                type="button"
                aria-pressed={mode === "3d"}
                onClick={() => setMode("3d")}
                className={cx("rounded px-2 py-0.5 text-[12px] font-medium transition-colors", FOCUS, mode === "3d" ? "bg-white/[0.16] text-[#f2f5f7]" : "text-[#c4d0db] hover:text-[#f2f5f7]")}
              >
                3D
              </button>
              <button
                type="button"
                aria-pressed={mode === "2d"}
                onClick={() => setMode("2d")}
                className={cx("rounded px-2 py-0.5 text-[12px] font-medium transition-colors", FOCUS, mode === "2d" ? "bg-white/[0.16] text-[#f2f5f7]" : "text-[#c4d0db] hover:text-[#f2f5f7]")}
              >
                2D
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onOpen}
            className={cx("inline-flex shrink-0 items-center gap-1 rounded px-1 py-1 text-[13px] font-medium text-[#2dd4a7] transition-colors hover:text-[#6ee7b7] disabled:opacity-40", FOCUS)}
          >
            Open <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>

      {mode === "3d" && scene3d ? (
        <div className={cx("flex flex-1 flex-col overflow-hidden transition-opacity duration-200", loading && "opacity-60")}>
          <SceneView scene={scene3d} dark={true} stage="dark" compact autoRotate initialMix={0.72} />
        </div>
      ) : mode === "3d" && !molecule ? (
        <div className="studio-stage flex min-h-[380px] flex-1 items-center justify-center px-4 py-3">
          <p role={trouble ? "alert" : "status"} className={cx("text-center text-[13px]", trouble ? "text-amber-400" : "text-[#b4c2cf]")}>
            {trouble ? `Preview unavailable: ${trouble}` : `Loading ${name}\u2026`}
          </p>
        </div>
      ) : (
        <>
          <div className={cx("studio-stage flex min-h-[380px] flex-1 items-center px-6 py-4 transition-opacity duration-200 sm:min-h-[410px]", loading && "opacity-60")}>
            {molecule ? (
              <div className="mx-auto w-full max-w-[460px]">
                <Structure molecule={molecule} dark={true} appear selected={selected} onSelect={setSelected} />
              </div>
            ) : (
              <p role={trouble ? "alert" : "status"} className={cx("w-full text-center text-[13px]", trouble ? "text-amber-400" : "text-[#b4c2cf]")}>
                {trouble ? `Preview unavailable: ${trouble}` : `Loading ${name}\u2026`}
              </p>
            )}
          </div>
          <figcaption className="truncate border-t border-white/[0.08] bg-[#0c1219] px-4 py-2.5 text-[13px] text-[#c4d0db]">
            {molecule && selected !== null ? (
              <span className="text-[#f2f5f7]">{typeLine(molecule.beads[selected].type)}</span>
            ) : molecule ? (
              <>
                <span className="font-medium text-[#f2f5f7]">{previewLine(name, molecule)}</span>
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
