/** The quiet drawing behind the first screen: the back bar out of focus, with lights that glow slowly in front of it. */
import { useEffect, useRef } from "react";
import { glow, mulberry, shelf, silhouette } from "../lib/backdrop";
import { FAMILY } from "../lib/colours";

interface Light {
  /** px */
  x: number;
  y: number;
  radius: number;
  colour: string;
  /** s for one swell and fade, and s by which it is ahead */
  period: number;
  ahead: number;
  /** px to either side */
  sway: number;
}

/** drawings in a second: the lights change slowly, so more would only cost battery */
const RATE = 24;
/** the shelves are drawn this many times smaller and stretched, which is what puts them out of focus in every browser */
const SOFT = 10;
/** where the boards of the shelves lie, as shares of the height of the window */
const BOARDS = [0.34, 0.66, 0.98];

/** Convert a #rrggbb (or #rgb) colour into an rgba() string for smooth gradient fades without dark fringes. */
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The shelves with what stands on them, small and still: drawn once for a window and a theme. */
function backBar(width: number, height: number, dark: boolean): HTMLCanvasElement {
  const still = document.createElement("canvas");
  still.width = Math.max(1, Math.ceil(width / SOFT));
  still.height = Math.max(1, Math.ceil(height / SOFT));
  const g = still.getContext("2d");
  if (!g) throw new Error("this browser gives no 2D canvas to draw the back bar on");
  g.scale(1 / SOFT, 1 / SOFT);
  const random = mulberry(20261229);
  const unit = Math.max(96, Math.min(190, height * 0.19));
  const ink = dark ? "#f4f4f6" : "#111317";
  for (const share of BOARDS) {
    const board = height * share;
    g.globalAlpha = dark ? 0.05 : 0.035;
    g.fillStyle = ink;
    g.fillRect(0, board, width, unit * 0.045);
    for (const vessel of shelf(random, width, unit)) {
      // glasses are clear, bottles carry the colour of what is in them
      g.fillStyle = vessel.kind === "bottle" ? (dark ? FAMILY[vessel.tint].fillDark : FAMILY[vessel.tint].fill) : ink;
      g.globalAlpha = vessel.kind === "bottle" ? (dark ? 0.10 : 0.075) : dark ? 0.06 : 0.045;
      g.beginPath();
      silhouette(vessel).forEach(([x, y], i) => (i ? g.lineTo(vessel.x + x, board - y) : g.moveTo(vessel.x + x, board - y)));
      g.closePath();
      g.fill();
    }
  }
  return still;
}

function lights(width: number, height: number, dark: boolean): Light[] {
  const random = mulberry(1229);
  const count = Math.max(7, Math.min(20, Math.round((width * height) / 95000)));
  const warm = dark ? "#f3bd58" : "#eaa51a";
  const others = (["N", "P", "Q"] as const).map((f) => (dark ? FAMILY[f].fillDark : FAMILY[f].fill));
  return Array.from({ length: count }, () => ({
    x: random() * width,
    // most lights hang near a shelf, where the glass is
    y: height * (BOARDS[Math.floor(random() * BOARDS.length)] - 0.04 - random() * 0.22),
    radius: 14 + random() * 38,
    colour: random() < 0.62 ? warm : others[Math.floor(random() * others.length)],
    period: 7 + random() * 9,
    ahead: random() * 16,
    sway: 3 + random() * 6,
  }));
}

function paint(g: CanvasRenderingContext2D, width: number, height: number, bar: HTMLCanvasElement, discs: Light[], time: number, dark: boolean) {
  g.clearRect(0, 0, width, height);
  g.globalAlpha = 1;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(bar, 0, 0, bar.width * SOFT, bar.height * SOFT);
  for (const light of discs) {
    const bright = 0.3 + 0.7 * glow(time, light.period, light.ahead);
    const x = light.x + Math.sin((2 * Math.PI * (time + light.ahead)) / (light.period * 2)) * light.sway;
    const peak = (dark ? 0.16 : 0.085) * bright;
    const bloom = g.createRadialGradient(x, light.y, 0, x, light.y, light.radius);
    bloom.addColorStop(0, withAlpha(light.colour, peak));
    bloom.addColorStop(0.45, withAlpha(light.colour, peak * 0.7));
    bloom.addColorStop(1, withAlpha(light.colour, 0));
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(x, light.y, light.radius, 0, Math.PI * 2);
    g.fillStyle = bloom;
    g.fill();
  }
}

/**
 * Fills its parent, which must be placed (relative) and as tall as the screen it lies behind; the drawing itself stays
 * in the window while the page moves. With "reduce motion" set, one still drawing is shown.
 */
export function Backdrop({ dark }: { dark: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const g = element.getContext("2d");
    if (!g) {
      console.warn("Barback: this browser gives no 2D canvas, so the first screen is shown without its backdrop.");
      return;
    }
    const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let bar: HTMLCanvasElement | null = null;
    let discs: Light[] = [];
    let frame = 0;
    let last = 0;
    let clock = 0;

    const draw = () => {
      if (bar) paint(g, width, height, bar, discs, clock, dark);
    };
    const fit = () => {
      const pixel = Math.min(2, window.devicePixelRatio || 1);
      width = element.clientWidth;
      height = element.clientHeight;
      if (!width || !height) return;
      element.width = Math.round(width * pixel);
      element.height = Math.round(height * pixel);
      g.setTransform(pixel, 0, 0, pixel, 0, 0);
      bar = backBar(width, height, dark);
      discs = lights(width, height, dark);
      draw();
    };
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      if (now - last < 1000 / RATE) return;
      clock += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      draw();
    };
    const run = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (!still && !document.hidden) frame = requestAnimationFrame(step);
    };

    fit();
    run();
    const watcher = new ResizeObserver(fit);
    watcher.observe(element);
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      document.removeEventListener("visibilitychange", run);
    };
  }, [dark]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[108vh] max-h-[980px] overflow-hidden [mask-image:linear-gradient(to_bottom,rgba(0,0,0,0.92)_0%,rgba(0,0,0,0.48)_58%,transparent_100%)]"
    >
      <canvas ref={canvas} className="block h-full w-full" />
    </div>
  );
}
