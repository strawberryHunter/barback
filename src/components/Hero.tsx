/**
 * The opening of the page: one example molecule across its whole width, as Martini 3 beads on the left of a line and as
 * atoms on the right of it. The line can be dragged. Below it the ways in, and how often the mapping is the published one.
 */
import { MoveHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { explainType } from "../lib/guide";
import { EXAMPLES } from "../lib/menu";
import { PAINT, water } from "../lib/plate";
import { NameBox } from "./DropZone";
import { DATA } from "./Figures";
import { nameWidth, Painting, plateOf, useBox, type Seen } from "./Plate";
import { cx, FOCUS_GROUND, FOCUS, LINK } from "./ui";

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

/** How far the line goes, in % of the width: it never leaves the picture. */
const ENDS = [4, 96] as const;
/** Where it stands at first. */
const REST = 52;

/** How long the line takes to come in, ms. */
const ARRIVAL = 1300;

/** Where the line is at the part `t` (0 to 1) of its one way in: from all beads to where it rests, fast at first. */
export const arrive = (t: number): number => (t >= 1 ? REST : REST + (ENDS[1] - REST) * (1 - t) ** 4);

/** True for a reader who asked for no motion, and where there is no window to ask. */
const isCalm = (): boolean => typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The place of the line after a key, in %; null for a key that does not move it. */
export function lineAfter(key: string, at: number, wide = false): number | null {
  const step = wide ? 10 : 2;
  const to = { ArrowLeft: at - step, ArrowDown: at - step, ArrowRight: at + step, ArrowUp: at + step, PageDown: at - 10, PageUp: at + 10, Home: ENDS[0], End: ENDS[1] }[key];
  return to === undefined ? null : Math.min(ENDS[1], Math.max(ENDS[0], to));
}

/** Where the line stands for a pointer at `x` over a picture from `left` with a `width`, all in CSS pixels; in %. */
export const lineAt = (x: number, left: number, width: number): number => Math.min(ENDS[1], Math.max(ENDS[0], (100 * (x - left)) / width));

export function Hero({
  onOpenFiles,
  onExample,
  onLookup,
  onBack,
  seed,
  busy,
  isHeld,
  error,
}: {
  onOpenFiles: () => void;
  onExample: (file: string) => void;
  onLookup: (query: string) => void;
  onBack: () => void;
  seed: { text: string; n: number } | null;
  busy: boolean;
  isHeld: boolean;
  error: string | null;
}) {
  const [file, setFile] = useState(EXAMPLES[0].file);
  const example = EXAMPLES.find((e) => e.file === file) ?? EXAMPLES[0];
  const [cut, setCut] = useState<number>(() => (isCalm() ? REST : ENDS[1]));
  const [selected, setSelected] = useState<number | null>(null);
  const [places, setPlaces] = useState<Seen[]>([]);
  const [named, setNamed] = useState<Seen[]>([]);
  const [box, size] = useBox();
  const title = useRef<HTMLHeadingElement>(null);
  const plate = useMemo(() => plateOf(file), [file]);

  // the molecule takes the room between the title and the handle of the line
  const top = size && title.current ? title.current.offsetTop + title.current.offsetHeight : 150;
  const view = useMemo(() => {
    if (!size) return null;
    const room = size.height - top - (size.width < 640 ? 84 : 62);
    const scale = Math.min(room / plate.height, (size.width * (size.width < 640 ? 0.96 : 0.9)) / plate.width, 74);
    return { ...size, scale, middle: [size.width / 2, top + (size.width < 640 ? 14 : 0) + room / 2] as const };
  }, [size, top, plate]);
  const [beads, atoms] = useMemo(() => {
    if (!view) return [[], []];
    // water fills the picture from its middle, which is not the middle of the molecule
    const sink = (view.middle[1] - view.height / 2) / view.scale;
    const around = (as: "beads" | "atoms") => water(view.width / view.scale, view.height / view.scale, as).map((s) => ({ ...s, y: s.y + sink }));
    return [[...plate.beads, ...around("beads")], [...plate.atoms, ...around("atoms")]];
  }, [view, plate]);

  useEffect(() => setSelected(null), [file]);
  // the line comes in once, when the first picture stands; a hand on it, or a reader who wants no motion, ends that
  const isPainted = places.length > 0;
  const coming = useRef(0);
  useEffect(() => {
    if (!isPainted || isCalm()) return;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, now - start) / ARRIVAL;
      setCut(arrive(t));
      if (t < 1) coming.current = requestAnimationFrame(step);
    };
    coming.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(coming.current);
  }, [isPainted]);

  const dragged = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !box.current) return;
    const { left, width } = box.current.getBoundingClientRect();
    setCut(lineAt(e.clientX, left, width));
  };
  const pressed = (e: KeyboardEvent) => {
    const to = lineAfter(e.key, cut, e.shiftKey);
    if (to === null) return;
    e.preventDefault();
    cancelAnimationFrame(coming.current);
    setCut(to);
  };

  const agreement = DATA.agreement.rows[0];
  const share = (who: "ours" | "theirs") => `${agreement[who].value.toFixed(1)} %`;

  return (
    <section aria-label="Open a structure">
      <div ref={box} className="relative h-[460px] overflow-hidden bg-ground text-cream sm:h-[560px] lg:h-[clamp(560px,calc(100svh-236px),940px)]">
        {view && (
          <>
            <Painting spheres={atoms} width={view.width} height={view.height} scale={view.scale} middle={view.middle} ground={PAINT.ground} count={plate.atoms.length} onSeen={setNamed} />
            {named.map((p, k) => {
              const name = plate.elements[k];
              if (!name || p.wide < nameWidth(name) + 8 || p.x - nameWidth(name) / 2 < (cut / 100) * view.width) return null;
              return (
                <span key={k} aria-hidden="true" style={{ left: p.x, top: p.y }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[17px] font-semibold leading-none text-[#0c2226] sm:text-[19px]">
                  {name}
                </span>
              );
            })}
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }}>
              <Painting spheres={beads} width={view.width} height={view.height} scale={view.scale} middle={view.middle} ground={PAINT.ground} count={plate.beads.length} onSeen={setPlaces} />
              {places.map((p, k) => {
                // a name stands on a bead that shows enough of itself, and goes when the line has passed it
                const room = plate.types[k] ? nameWidth(plate.types[k]) : Infinity;
                if (p.wide < room || p.x + room / 2 > (cut / 100) * view.width) return null;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={selected === k}
                    onClick={() => setSelected((was) => (was === k ? null : k))}
                    style={{ left: p.x, top: p.y }}
                    className={cx("absolute min-h-8 -translate-x-1/2 -translate-y-1/2 rounded-full px-2 text-[17px] font-semibold text-[#0c2226] transition-colors hover:bg-[#0c2226] hover:text-cream aria-pressed:bg-[#0c2226] aria-pressed:text-cream sm:text-[19px]", FOCUS_GROUND)}
                  >
                    {plate.types[k]}
                  </button>
                );
              })}
            </div>
          </>
        )}
        <div className="pointer-events-none relative mx-auto page-width px-4 sm:px-5">
          <h1 ref={title} className="font-display pt-6 text-[clamp(24px,7.6vw,34px)] leading-[1.08] sm:pt-7 sm:leading-[1.04] sm:text-[48px] xl:text-[60px] min-[1900px]:text-[76px]">
            Atoms in, <br className="sm:hidden" />
            Martini 3 beads out. <br />
            And back to atoms.
          </h1>
        </div>
        {view && (
          <div className="absolute bottom-0" style={{ left: `${cut}%`, top: top + 20 }}>
            <span aria-hidden="true" className="absolute bottom-10 top-0 -ml-[2px] w-1 bg-cream" />
            <span className="absolute bottom-[29px] right-11 whitespace-nowrap text-[18px] font-semibold leading-none sm:text-[20px]">{plate.beads.length} beads</span>
            <span className="absolute bottom-[29px] left-11 whitespace-nowrap text-[18px] font-semibold leading-none sm:text-[20px]">{plate.atoms.length} heavy atoms</span>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Line between the beads and the atoms"
              aria-valuemin={ENDS[0]}
              aria-valuemax={ENDS[1]}
              aria-valuenow={Math.round(cut)}
              aria-valuetext={`${Math.round(cut)} % of the picture shown as beads`}
              onKeyDown={pressed}
              onPointerDown={(e) => {
                cancelAnimationFrame(coming.current);
                e.currentTarget.setPointerCapture(e.pointerId);
                e.preventDefault();
                e.currentTarget.focus({ preventScroll: true });
              }}
              onPointerMove={dragged}
              className={cx("absolute bottom-3 -ml-7 grid size-14 cursor-ew-resize touch-none place-items-center rounded-full border-[3px] border-[#0c2226] bg-cream text-[#0c2226] transition-transform hover:scale-105 active:scale-95", FOCUS_GROUND)}
            >
              <MoveHorizontal className="size-6" strokeWidth={2.5} aria-hidden="true" />
            </div>
          </div>
        )}
      </div>

      <div className="bg-deep text-cream">
        <div className="mx-auto flex page-width flex-wrap items-center justify-between gap-x-10 px-4 py-2 sm:px-5 lg:min-h-[68px] lg:flex-nowrap">
          <div role="group" aria-label="Example molecules" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 lg:shrink-0 lg:flex-nowrap">
            {EXAMPLES.map((e) => (
              <button
                key={e.file}
                type="button"
                aria-pressed={e.file === file}
                title={e.what}
                onClick={() => {
                  setFile(e.file);
                  setCut(REST);
                }}
                className={cx("h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[16px] font-medium transition-colors sm:h-10", FOCUS_GROUND, e.file === file ? "bg-cream text-[#0c2226]" : "text-cream hover:bg-cream/15")}
              >
                {e.name}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="min-w-0 py-1.5 text-[16px] leading-snug">
            {selected !== null && plate.types[selected] ? `${typeLine(plate.types[selected])}. ` : `${previewLine({ chem: { atoms: plate.atoms }, beads: plate.beads })}. Press a bead to read its type. `}
            <button type="button" disabled={busy} onClick={() => onExample(example.file)} className={cx("font-semibold underline decoration-1 underline-offset-4 hover:decoration-2 disabled:opacity-50", FOCUS_GROUND)}>
              Open the model
            </button>
          </p>
        </div>
      </div>

      <div className="border-b border-line bg-side">
        <div className="mx-auto grid page-width grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-6 px-4 py-6 sm:px-5 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            {error && (
              <p role="alert" className="mb-4 max-w-[72ch] rounded-lg border border-warn px-3.5 py-2 text-[17px] text-warn">
                {error}
              </p>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <button
                type="button"
                onClick={onOpenFiles}
                className={cx("h-14 shrink-0 rounded-full px-7 text-[19px] font-semibold transition-colors", FOCUS, isHeld ? "bg-accent text-on-accent" : "bg-ink text-paper hover:bg-accent hover:text-on-accent")}
              >
                {isHeld ? "Drop files to open" : busy ? "Reading\u2026" : "Choose a structure"}
              </button>
              <div className="min-w-0 sm:w-[26rem]">
                <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
              </div>
            </div>
            <p className="mt-3 max-w-[76ch] text-[16px] leading-[1.5] text-muted">
              PDB, GRO, ITP, SDF, MOL2 or XYZ, also dropped anywhere on this page. Files stay in your browser; a name or SMILES is sent to PubChem for a 3D structure. For the other way,{" "}
              <button type="button" onClick={onBack} className={LINK}>
                open a coarse-grained system
              </button>
              .
            </p>
          </div>
          <div className="self-start">
            <dl className="grid w-fit grid-cols-2 gap-x-10">
              {(
                [
                  ["ours", "Barback"],
                  ["theirs", DATA.agreement.tool],
                ] as const
              ).map(([who, name]) => (
                <div key={who} className="flex flex-col-reverse justify-end">
                  <dt className="mt-1 text-[17px] font-semibold leading-snug text-ink">{name}</dt>
                  <dd className="font-display nums whitespace-nowrap text-[34px] leading-none text-ink sm:text-[42px]">{share(who)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1.5 text-[16px] leading-snug text-muted">same mapping as published, {agreement.n} unseen molecules</p>
          </div>
        </div>
      </div>
    </section>
  );
}
