/** Painted molecules on the page: the canvas that lib/plate.ts fills, and the band with a title that opens every page. */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import plates from "../data/plates.json";
import type { MoleculeResult } from "../lib/analyze";
import { cast, figures, paint, PAINT, seen, water, type Sphere, type Vec } from "../lib/plate";
import { cx } from "./ui";

export type PlateFile = keyof typeof plates;

/** ATP is thinner seen from its edge, and its names can still be read there: the turn about its long axis, degrees. */
const ROLL: Record<string, number> = { "ATP.pdb": -75 };

/** An example molecule as spheres, lying along the page. */
export function plateOf(file: string): ReturnType<typeof figures> & { types: string[]; elements: string[] } {
  const plate = (plates as unknown as Record<string, { atoms: [string, ...Vec][]; beads: [string, ...Vec][] }>)[file];
  if (!plate) throw new Error(`${file} has no painted figure: run scripts/plates.ts`);
  const place = ([, x, y, z]: [string, ...Vec]): Vec => [x, y, z];
  const types = plate.beads.map(([type]) => type);
  return { ...figures({ atoms: plate.atoms.map(([el]) => ({ el })), xyz: plate.atoms.map(place), beads: types.map((type) => ({ type })), positions: plate.beads.map(place) }, ROLL[file]), types, elements: plate.atoms.map(([el]) => el) };
}

/** Width and height of a box in CSS pixels; a change is taken over once it has stood for a moment, as a picture is not painted for every step of a drag. */
export function useBox(): [RefObject<HTMLDivElement>, { width: number; height: number } | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    const watch = new ResizeObserver(([entry]) => {
      const now = { width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) };
      if (!now.width || !now.height) return;
      clearTimeout(timer);
      timer = setTimeout(() => setBox(now), first ? 0 : 140);
      first = false;
    });
    watch.observe(element);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
  }, []);
  return [ref, box];
}

/** Pixels painted for a CSS pixel: two, so that the ink has no steps, and fewer where the picture would become too large to paint at once. */
export const density = (width: number, height: number): number => Math.min(2, Math.sqrt(6e6 / (width * height)));

/** The height of a name on a bead, CSS pixels. */
const NAME = 18;

export interface Seen {
  x: number;
  y: number;
  /** the room for a name there */
  wide: number;
}

/** A painted picture of spheres (Å) at `scale` CSS pixels per Å. `onSeen` is told where a name fits on the first `count` spheres. */
export function Painting({ spheres, width, height, scale, middle, ground, line = 3, count = 0, onSeen, className }: { spheres: readonly Sphere[]; width: number; height: number; scale: number; middle: readonly [number, number]; ground?: string; line?: number; count?: number; onSeen?: (places: Seen[]) => void; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mx, my] = middle;
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const d = density(width, height);
    const [w, h] = [Math.round(width * d), Math.round(height * d)];
    const picture = cast(spheres, w, h, scale * d, [mx * d, my * d]);
    element.width = w;
    element.height = h;
    context.putImageData(new ImageData(paint(picture, spheres, Math.max(2, line * d), ground), w, h), 0, 0);
    onSeen?.(seen(picture, count, Math.round(NAME * d)).map((s) => ({ x: s.x / d, y: s.y / d, wide: s.wide / d })));
  }, [spheres, width, height, scale, mx, my, ground, line, count, onSeen]);
  return <canvas ref={canvas} aria-hidden="true" className={cx("absolute inset-0 h-full w-full", className)} />;
}

/** How wide a name of a bead or an atom is, CSS pixels: wide enough for the widest letters of the face. */
export const nameWidth = (name: string): number => 10.6 * name.length + 4;

/** Painted water that fills the box it stands in, `scale` CSS pixels for an Å: larger and so calmer where much is written on it. */
export function Water({ as, scale = 17 }: { as: "beads" | "atoms"; scale?: number }) {
  const [ref, box] = useBox();
  const spheres = useMemo(() => (box ? water(box.width / scale, box.height / scale, as) : []), [box, as, scale]);
  return (
    <div ref={ref} aria-hidden="true" className="absolute inset-0 overflow-hidden bg-ground">
      {box && <Painting spheres={spheres} width={box.width} height={box.height} scale={scale} middle={[box.width / 2, box.height / 2]} ground={PAINT.ground} />}
    </div>
  );
}

type Plate = ReturnType<typeof plateOf>;

/** A molecule painted without a ground, as large as its box allows; with `names` the type stands on every bead that has room for it. */
export function Portrait({ plate, as, line, names = false, title, className }: { plate: Pick<Plate, "atoms" | "beads" | "width" | "height" | "types">; as: "beads" | "atoms"; line?: number; names?: boolean; title?: string; className?: string }) {
  const [ref, box] = useBox();
  const [places, setPlaces] = useState<Seen[]>([]);
  const scale = box ? Math.min((box.width - 4) / plate.width, (box.height - 4) / plate.height) : 1;
  return (
    <div ref={ref} className={cx("relative", className)} {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}>
      {box && <Painting spheres={plate[as]} width={box.width} height={box.height} scale={scale} middle={[box.width / 2, box.height / 2]} line={line} count={names ? plate.types.length : 0} onSeen={names ? setPlaces : undefined} />}
      {places.map((p, k) => {
        const type = plate.types[k];
        return (
          type &&
          p.wide >= nameWidth(type) && (
            <span key={k} style={{ left: p.x, top: p.y }} className="absolute -translate-x-1/2 -translate-y-1/2 text-[17px] font-semibold leading-none text-[#0c2226]">
              {type}
            </span>
          )
        );
      })}
    </div>
  );
}

/** A molecule on water in a band, filling its box: beads on the left of a line, atoms on the right of it, and the water to match up to the edge of the page. */
export function Halves({ plate }: { plate: Pick<Plate, "atoms" | "beads" | "width" | "height" | "types"> }) {
  return (
    <div className="relative h-full w-full">
      <Portrait plate={plate} as="beads" className="h-full w-full" />
      <div className="absolute inset-y-0 left-1/2 right-[-50vw] overflow-hidden">
        <Water as="atoms" />
      </div>
      <div className="absolute inset-0" style={{ clipPath: "inset(0 0 0 50%)" }}>
        <Portrait plate={plate} as="atoms" className="h-full w-full" />
      </div>
      <span aria-hidden="true" className="absolute inset-y-0 left-1/2 -ml-[2px] w-1 bg-cream" />
    </div>
  );
}

/** A molecule of the reader as spheres, or null where its file holds no places for the atoms or the beads. */
export function plateFor(m: Pick<MoleculeResult, "chem" | "xyz" | "beads" | "positions">): Pick<Plate, "atoms" | "beads" | "width" | "height" | "types"> | null {
  if (!m.beads.length || m.xyz.length < m.chem.atoms.length || m.positions.length !== m.beads.length) return null;
  return { ...figures({ atoms: m.chem.atoms, xyz: m.xyz, beads: m.beads, positions: m.positions }), types: m.beads.map((b) => b.type) };
}

/** One sphere of a bead size, its diameter in CSS pixels, with its letter. */
export function Ball({ letter, across, fill }: { letter: string; across: number; fill: string }) {
  const spheres = useMemo<Sphere[]>(() => [{ x: 0, y: 0, z: 0, r: 1, fill, line: PAINT.ink, figure: true }], [fill]);
  const size = across + 4;
  return (
    <div className="relative" style={{ width: size, height: size }} aria-hidden="true">
      <Painting spheres={spheres} width={size} height={size} scale={across / 2} middle={[size / 2, size / 2]} />
      <span className="absolute inset-0 grid place-items-center text-[20px] font-semibold text-[#0c2226]">{letter}</span>
    </div>
  );
}

/** A section on painted water across the whole page: inside it the colours are those of the water. */
export function OnWater({ as, children }: { as: "beads" | "atoms"; children: ReactNode }) {
  return (
    <div className="on-water relative text-ink">
      <Water as={as} scale={44} />
      <div className="relative mx-auto page-width px-4 sm:px-5 [&>section]:border-t-0">{children}</div>
    </div>
  );
}

/** The frame of a page to read: its title and one sentence on painted water, with a molecule where there is room for one, then the page on paper. */
export function Page({ children, ...band }: { title: string; lede: ReactNode; file: PlateFile; halves?: boolean; nav?: ReactNode; children: ReactNode }) {
  return (
    <div className="w-full bg-paper">
      <Band {...band} />
      {/* the band is the line above the first part */}
      <div className="mx-auto page-width px-4 pt-2 sm:px-5 [&>section:first-child]:border-t-0">{children}</div>
    </div>
  );
}

/** The title of a page on painted water, with a molecule at the right of a wide page; with `halves` it is beads on the left of a line and atoms on the right. */
function Band({ title, lede, file, halves = false, nav }: { title: string; lede: ReactNode; file: PlateFile; halves?: boolean; nav?: ReactNode }) {
  const plate = useMemo(() => plateOf(file), [file]);
  return (
    <div className="relative overflow-hidden bg-ground text-cream">
      <Water as="beads" />
      <div className="relative mx-auto page-width px-4 sm:px-5">
        {/* taller than the band, so that its edge cuts the figure */}
        <div className="absolute -inset-y-[9%] right-5 hidden w-[36%] lg:block">{halves ? <Halves plate={plate} /> : <Portrait plate={plate} as="beads" className="h-full w-full" />}</div>
        <header className="relative py-9 sm:py-12 lg:max-w-[58%]">
          <h1 className="font-display text-[36px] leading-[1.06] sm:text-[48px]">{title}</h1>
          <p className="mt-3.5 max-w-[60ch] text-[18px] leading-[1.5]">{lede}</p>
        </header>
        {nav && <div className="relative">{nav}</div>}
      </div>
    </div>
  );
}
