/** Beads and the atoms that came out of them, in one picture that is turned by hand. Lengths are nm. */
import { ChevronLeft, ChevronRight, Droplets, Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Scene } from "../lib/backmap/job";
import { atomRadius, beadRadius, blend, bondsAmong, boxFits, ease, elementColour, moleculeColour, moleculesOf, shown, span, turned, waterColour } from "../lib/scene3d";
import { cx, FOCUS, IconButton } from "./ui";

/** Points the picture draws at most; beyond that one molecule in so many is shown, and the page says so. */
const BUDGET = 60000;
const START = { yaw: 0.6, pitch: 0.32, zoom: 1 };
/** ms the atoms take to come out of their beads once they are placed */
const REVEAL = 1500;

interface View {
  yaw: number;
  pitch: number;
  zoom: number;
}

interface Picked {
  beads: Uint32Array;
  atoms: Uint32Array;
  beadBonds: Uint32Array;
  atomBonds: Uint32Array;
  middle: [number, number, number];
  reach: number;
  every: number;
  isAlone: boolean;
  /** carbon and hydrogen take the colour of their molecule, so many molecules of one kind can be told apart */
  byMolecule: boolean;
}

const sprites = new Map<string, HTMLCanvasElement>();

/** A lit ball in one colour, drawn once and stamped wherever a bead or an atom goes. */
function sprite(colour: string): HTMLCanvasElement {
  let ball = sprites.get(colour);
  if (ball) return ball;
  ball = document.createElement("canvas");
  ball.width = ball.height = 64;
  const g = ball.getContext("2d");
  if (!g) throw new Error("this browser gives no 2D canvas to draw the beads on");
  const shade = g.createRadialGradient(23, 21, 2, 32, 32, 31);
  shade.addColorStop(0, blend(colour, "#ffffff", 0.62));
  shade.addColorStop(0.48, colour);
  shade.addColorStop(1, blend(colour, "#000000", 0.4));
  g.fillStyle = shade;
  g.beginPath();
  g.arc(32, 32, 31, 0, 2 * Math.PI);
  g.fill();
  sprites.set(colour, ball);
  return ball;
}

/** Draws one frame. `mix` is 0 for beads alone and 1 for atoms with the beads as ghosts; widths are device pixels. */
function paint(ctx: CanvasRenderingContext2D, width: number, height: number, pixel: number, scene: Scene, view: View, mix: number, picked: Picked, dark: boolean) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const { beads, atoms } = scene;
  const e = atoms ? ease(mix) : 0;
  const m = turned(view.yaw, view.pitch);
  const [mx, my, mz] = picked.middle;
  const unit = (0.46 * Math.min(width, height) * view.zoom) / picked.reach;
  const eye = 6 * picked.reach;
  const [cx0, cy0] = [width / 2, height / 2];

  const nb = picked.beads.length;
  const na = atoms && e > 0 ? picked.atoms.length : 0;
  const nbb = e < 1 ? picked.beadBonds.length / 2 : 0;
  const nab = atoms && e > 0 ? picked.atomBonds.length / 2 : 0;

  // where every shown bead and atom lands: x and y on the canvas, z towards the eye, and how much nearer things grow
  const beadCount = beads.positions.length / 3;
  const bx = new Float32Array(beadCount);
  const by = new Float32Array(beadCount);
  const bz = new Float32Array(beadCount);
  const bs = new Float32Array(beadCount);
  const bp = beads.positions;
  for (let k = 0; k < nb; k++) {
    const b = picked.beads[k];
    const [x, y, z] = [bp[3 * b] - mx, bp[3 * b + 1] - my, bp[3 * b + 2] - mz];
    const depth = m[6] * x + m[7] * y + m[8] * z;
    const grow = eye / (eye - depth);
    bx[b] = cx0 + (m[0] * x + m[1] * y + m[2] * z) * unit * grow;
    by[b] = cy0 - (m[3] * x + m[4] * y + m[5] * z) * unit * grow;
    bz[b] = depth;
    bs[b] = grow;
  }
  const atomCount = atoms ? atoms.positions.length / 3 : 0;
  const ax = new Float32Array(na ? atomCount : 0);
  const ay = new Float32Array(na ? atomCount : 0);
  const az = new Float32Array(na ? atomCount : 0);
  const as = new Float32Array(na ? atomCount : 0);
  if (atoms && na) {
    const ap = atoms.positions;
    for (let k = 0; k < na; k++) {
      const a = picked.atoms[k];
      const b = atoms.bead[a];
      // an atom starts in the middle of its bead and ends where it was placed
      const x = bp[3 * b] + (ap[3 * a] - bp[3 * b]) * e - mx;
      const y = bp[3 * b + 1] + (ap[3 * a + 1] - bp[3 * b + 1]) * e - my;
      const z = bp[3 * b + 2] + (ap[3 * a + 2] - bp[3 * b + 2]) * e - mz;
      const depth = m[6] * x + m[7] * y + m[8] * z;
      const grow = eye / (eye - depth);
      ax[a] = cx0 + (m[0] * x + m[1] * y + m[2] * z) * unit * grow;
      ay[a] = cy0 - (m[3] * x + m[4] * y + m[5] * z) * unit * grow;
      az[a] = depth;
      as[a] = grow;
    }
  }

  // everything is drawn from the back to the front
  const total = nb + na + nbb + nab;
  const depth = new Float32Array(total);
  for (let k = 0; k < nb; k++) depth[k] = bz[picked.beads[k]];
  for (let k = 0; k < na; k++) depth[nb + k] = az[picked.atoms[k]];
  for (let k = 0; k < nbb; k++) depth[nb + na + k] = (bz[picked.beadBonds[2 * k]] + bz[picked.beadBonds[2 * k + 1]]) / 2;
  for (let k = 0; k < nab; k++) depth[nb + na + nbb + k] = (az[picked.atomBonds[2 * k]] + az[picked.atomBonds[2 * k + 1]]) / 2 - 0.001;
  const order = new Uint32Array(total);
  for (let k = 0; k < total; k++) order[k] = k;
  order.sort((p, q) => depth[p] - depth[q]);

  // the box, behind everything
  if (!picked.isAlone && boxFits(scene.box, picked.reach)) {
    const [lx, ly, lz] = scene.box;
    const corner = (i: number) => {
      const [x, y, z] = [(i & 1 ? lx : 0) - mx, (i & 2 ? ly : 0) - my, (i & 4 ? lz : 0) - mz];
      const d = m[6] * x + m[7] * y + m[8] * z;
      const grow = eye / (eye - d);
      return [cx0 + (m[0] * x + m[1] * y + m[2] * z) * unit * grow, cy0 - (m[3] * x + m[4] * y + m[5] * z) * unit * grow];
    };
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark ? "#3f4739" : "#d3d9cf";
    ctx.lineWidth = pixel;
    ctx.beginPath();
    for (let i = 0; i < 8; i++)
      for (const bit of [1, 2, 4]) {
        if (i & bit) continue;
        const [p, q] = [corner(i), corner(i | bit)];
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
      }
    ctx.stroke();
  }

  // what is far away is fainter, so the eye can tell front from back
  const fog = (z: number) => 0.45 + 0.55 * Math.min(1, Math.max(0, (z + picked.reach) / (2 * picked.reach)));
  const beadBond = dark ? "#7f8a79" : "#8d9788";
  const atomBond = dark ? "#c5ccbf" : "#4d5749";
  const lost = dark ? "#b08a5a" : "#b98a50";
  const atomsShow = Math.min(1, Math.max(0, (e - 0.02) * 2.4));
  const carbonOf = (bead: number) => (picked.byMolecule ? moleculeColour(beads.molecule[bead], dark) : elementColour(6, dark));
  const hydrogens = new Map<string, string>();
  const hydrogenOf = (bead: number) => {
    if (!picked.byMolecule) return elementColour(1, dark);
    const carbon = carbonOf(bead);
    let colour = hydrogens.get(carbon);
    if (!colour) hydrogens.set(carbon, (colour = blend(carbon, "#ffffff", dark ? 0.6 : 0.68)));
    return colour;
  };
  ctx.lineCap = "round";
  for (let k = 0; k < total; k++) {
    const item = order[k];
    if (item < nb) {
      const b = picked.beads[item];
      const isLost = beads.molecule[b] < 0;
      const colour = isLost ? lost : beads.water[b] ? waterColour(dark) : beads.element[b] === 6 || beads.element[b] === 0 ? carbonOf(b) : elementColour(beads.element[b], dark);
      const r = Math.max(1.5 * pixel, beadRadius(beads.heavy[b]) * unit * bs[b]);
      const f = fog(bz[b]);
      ctx.globalAlpha = f * (isLost ? 0.9 : 1 - 0.93 * e);
      ctx.drawImage(sprite(colour), bx[b] - r, by[b] - r, 2 * r, 2 * r);
      if (e > 0.3 && !isLost) {
        // a ring keeps the shape of the bead in sight once it has thinned out
        ctx.globalAlpha = (f * 0.32 * (e - 0.3)) / 0.7;
        ctx.strokeStyle = colour;
        ctx.lineWidth = pixel;
        ctx.beginPath();
        ctx.arc(bx[b], by[b], r, 0, 2 * Math.PI);
        ctx.stroke();
      }
    } else if (item < nb + na) {
      const a = picked.atoms[item - nb];
      const element = atoms!.element[a];
      const r = Math.max(pixel, atomRadius(element) * unit * as[a]);
      ctx.globalAlpha = fog(az[a]) * atomsShow;
      ctx.drawImage(sprite(element === 6 ? carbonOf(atoms!.bead[a]) : element === 1 ? hydrogenOf(atoms!.bead[a]) : elementColour(element, dark)), ax[a] - r, ay[a] - r, 2 * r, 2 * r);
    } else if (item < nb + na + nbb) {
      const [p, q] = [picked.beadBonds[2 * (item - nb - na)], picked.beadBonds[2 * (item - nb - na) + 1]];
      ctx.globalAlpha = fog(depth[item]) * (1 - e) * 0.9;
      ctx.strokeStyle = beadBond;
      ctx.lineWidth = Math.max(1.5 * pixel, 0.075 * unit * bs[p]);
      ctx.beginPath();
      ctx.moveTo(bx[p], by[p]);
      ctx.lineTo(bx[q], by[q]);
      ctx.stroke();
    } else {
      const [p, q] = [picked.atomBonds[2 * (item - nb - na - nbb)], picked.atomBonds[2 * (item - nb - na - nbb) + 1]];
      ctx.globalAlpha = fog(depth[item]) * atomsShow * 0.9;
      ctx.strokeStyle = atomBond;
      ctx.lineWidth = Math.max(pixel, 0.026 * unit * as[p]);
      ctx.beginPath();
      ctx.moveTo(ax[p], ay[p]);
      ctx.lineTo(ax[q], ay[q]);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * The picture with its controls. `scene.atoms` is null until the atoms are placed; they come out of the beads when they
 * arrive. `show` asks for one molecule alone, as the list of molecules to look at does: `ask` is new for every asking.
 */
export function SceneView({ scene, dark, show = null }: { scene: Scene; dark: boolean; show?: { molecule: number; ask: number } | null }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 720, height: 420 });
  const [view, setView] = useState<View>(START);
  const [mix, setMix] = useState(0);
  const [water, setWater] = useState(false);
  const [alone, setAlone] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const molecules = useMemo(() => moleculesOf(scene), [scene]);
  const hasWater = useMemo(() => scene.beads.water.some((w) => w === 1), [scene]);
  const hasAtoms = scene.atoms !== null;
  const beadCount = scene.beads.positions.length / 3;

  // another system starts from the whole of it
  useEffect(() => setAlone(null), [beadCount, molecules.length]);

  // somebody asked for one molecule: it is shown alone, with its atoms
  const asked = show?.ask;
  useEffect(() => {
    if (!show) return;
    setAlone(show.molecule);
    if (hasAtoms) setMix(1);
    // only a new asking counts, not a new object that says the same
  }, [asked]);

  // the atoms come out of their beads once, when they arrive
  useEffect(() => {
    if (!hasAtoms) {
      setMix(0);
      return;
    }
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMix(1);
      return;
    }
    let handle = 0;
    const started = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / REVEAL);
      setMix(t);
      if (t < 1) handle = requestAnimationFrame(step);
    };
    handle = requestAnimationFrame(step);
    return () => cancelAnimationFrame(handle);
  }, [hasAtoms, scene.atoms]);

  const picked: Picked = useMemo(() => {
    // water alone is still worth a picture
    const { beads, atoms, every } = shown(scene, { water: water || molecules.length === 0, only: alone, budget: BUDGET });
    // the frame holds what is shown, not the box: one molecule in a large box would be a speck. A bead is 0.235 nm
    // from its middle to its edge, and the atoms reach a little further
    const { middle, reach } = span(scene.beads.positions, beads);
    return {
      beads,
      atoms,
      beadBonds: bondsAmong(scene.beads.bonds, beads, beadCount),
      atomBonds: scene.atoms ? bondsAmong(scene.atoms.bonds, atoms, scene.atoms.positions.length / 3) : new Uint32Array(0),
      middle,
      reach: reach + 0.3,
      every,
      isAlone: alone !== null,
      byMolecule: alone === null && molecules.length > 1,
    };
  }, [scene, water, alone, molecules.length, beadCount]);

  // the canvas is as wide as its frame and keeps its shape, so nothing is ever stretched
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => {
      const width = Math.max(240, Math.round(entry.contentRect.width));
      // as tall as its width asks for, but never taller than most of the window
      setSize({ width, height: Math.round(Math.max(260, Math.min(0.64 * window.innerHeight, width * (width < 520 ? 0.82 : 0.58)))) });
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const pixel = Math.min(2, window.devicePixelRatio || 1);
    const [width, height] = [Math.round(size.width * pixel), Math.round(size.height * pixel)];
    if (element.width !== width) element.width = width;
    if (element.height !== height) element.height = height;
    const ctx = element.getContext("2d");
    if (!ctx) throw new Error("this browser gives no 2D canvas to draw the beads on");
    const handle = requestAnimationFrame(() => paint(ctx, width, height, pixel, scene, view, mix, picked, dark));
    return () => cancelAnimationFrame(handle);
  }, [scene, view, mix, picked, dark, size]);

  // pinching on a trackpad zooms; a plain wheel still scrolls the page
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setView((v) => ({ ...v, zoom: Math.min(8, Math.max(0.4, v.zoom * Math.exp(-e.deltaY * 0.01))) }));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);

  const zoom = useCallback((by: number) => setView((v) => ({ ...v, zoom: Math.min(8, Math.max(0.4, v.zoom * by)) })), []);
  const turn = useCallback((yaw: number, pitch: number) => setView((v) => ({ ...v, yaw: v.yaw + yaw, pitch: Math.min(1.5, Math.max(-1.5, v.pitch + pitch)) })), []);
  const at = alone === null ? -1 : molecules.indexOf(alone);
  const atomCount = scene.atoms ? scene.atoms.positions.length / 3 : 0;

  return (
    <div>
      <div ref={frame} className="relative w-full overflow-hidden bg-side/60" style={{ height: size.height }}>
        <canvas
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label={`${beadCount.toLocaleString("en-US")} beads${hasAtoms ? ` and the ${atomCount.toLocaleString("en-US")} atoms that were placed on them` : ""}. Drag to turn, or use the arrow keys.`}
          className={cx("block cursor-grab touch-pan-y active:cursor-grabbing", FOCUS)}
          style={{ width: size.width, height: size.height }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            turn((e.clientX - drag.current.x) * 0.008, (e.clientY - drag.current.y) * 0.008);
            drag.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onDoubleClick={() => setView(START)}
          onKeyDown={(e) => {
            const step: Record<string, () => void> = {
              ArrowLeft: () => turn(-0.12, 0),
              ArrowRight: () => turn(0.12, 0),
              ArrowUp: () => turn(0, -0.12),
              ArrowDown: () => turn(0, 0.12),
              "+": () => zoom(1.2),
              "=": () => zoom(1.2),
              "-": () => zoom(1 / 1.2),
            };
            if (!step[e.key]) return;
            e.preventDefault();
            step[e.key]();
          }}
        />
        <div className="absolute right-2 top-2 flex gap-1 rounded-lg border border-line bg-paper/90 p-0.5">
          <IconButton label="Closer" onClick={() => zoom(1.25)} className="size-7">
            <Plus className="size-3.5" />
          </IconButton>
          <IconButton label="Further away" onClick={() => zoom(1 / 1.25)} className="size-7">
            <Minus className="size-3.5" />
          </IconButton>
          <IconButton label="Turn it back" onClick={() => setView(START)} className="size-7">
            <RotateCcw className="size-3.5" />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-line px-4 py-2.5">
        <label className={cx("flex min-w-[220px] flex-1 items-center gap-2.5 text-[14.5px]", hasAtoms ? "text-ink" : "text-muted")}>
          <span className="shrink-0">Beads</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={mix}
            disabled={!hasAtoms}
            onChange={(e) => setMix(Number(e.target.value))}
            aria-label="From the beads to the atoms"
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[rgb(var(--accent))] disabled:cursor-not-allowed disabled:opacity-40"
          />
          <span className="shrink-0">Atoms</span>
        </label>

        {alone === null ? (
          molecules.length > 1 && (
            <button type="button" onClick={() => setAlone(molecules[0])} className={cx("h-8 rounded-lg border border-line px-2.5 text-[14.5px] text-ink hover:bg-raised", FOCUS)}>
              One molecule
            </button>
          )
        ) : (
          <div className="flex items-center gap-1 text-[14.5px] text-ink">
            {/* a bead of water is no molecule of the list: it can be shown, not stepped through */}
            {at < 0 ? (
              <span className="px-1">One bead of water</span>
            ) : (
              <>
                <IconButton label="The molecule before" disabled={at <= 0} onClick={() => setAlone(molecules[at - 1])} className="size-7 disabled:opacity-30">
                  <ChevronLeft className="size-4" />
                </IconButton>
                <span className="nums min-w-[76px] text-center">
                  {(at + 1).toLocaleString("en-US")} of {molecules.length.toLocaleString("en-US")}
                </span>
                <IconButton label="The next molecule" disabled={at >= molecules.length - 1} onClick={() => setAlone(molecules[at + 1])} className="size-7 disabled:opacity-30">
                  <ChevronRight className="size-4" />
                </IconButton>
              </>
            )}
            <button type="button" onClick={() => setAlone(null)} className={cx("ml-1 h-8 rounded-lg border border-line px-2.5 hover:bg-raised", FOCUS)}>
              All of them
            </button>
          </div>
        )}

        {hasWater && molecules.length > 0 && alone === null && (
          <button
            type="button"
            aria-pressed={water}
            onClick={() => setWater((w) => !w)}
            className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[14.5px]", FOCUS, water ? "border-accent/50 bg-accent/10 text-ink" : "border-line text-muted hover:bg-raised hover:text-ink")}
          >
            <Droplets className="size-3.5" /> Water
          </button>
        )}
      </div>
      <p className="border-t border-line px-4 py-2 text-[13.5px] leading-relaxed text-muted">
        {hasAtoms ? "Drag to turn. The beads are as large as they are in Martini 3; the atoms are drawn small, so the bonds show." : "Drag to turn. Each bead is as large as it is in Martini 3, in the colour of the element that tells it apart."}
        {picked.every > 1 && ` A system this large is drawn thinned out: one molecule in ${picked.every}.`}
      </p>
    </div>
  );
}
