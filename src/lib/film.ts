/**
 * The short film BeadLens makes of a molecule: the atoms arrive, the beads form around them, the atoms step
 * back, and the measured numbers come up. Everything here is drawing on a 2D context, so the same code runs
 * in the browser on a canvas and in a test on a context that only writes down what it was asked to draw.
 */
import type { Analysis, MoleculeResult } from "./analyze";
import { fit, project, springLayout, type Point } from "./layout";
import { beadRadius } from "./sasa";
import { splitType } from "./typing";
import { beadName } from "./writers";

/** What the film needs from a canvas: a plain subset of CanvasRenderingContext2D. */
export interface Ctx {
  save(): void;
  restore(): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, from: number, to: number): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
}

export const WIDTH = 1280;
export const HEIGHT = 720;
export const FPS = 30;

const INK = "#12141a";
const MUTED = "#6b7280";
const PAPER = "#fbfbfd";
const LINE = "#e3e5ea";
const ACCENT = "#5b4cff";
const FAMILY: Record<string, string> = { P: "#2679e0", N: "#00a98a", C: "#f5731f", X: "#6b4ce3", Q: "#ed4730", D: "#ec80ad" };
const ELEMENT: Record<string, string> = { N: "#2e70d1", O: "#d14030", S: "#c9a325", P: "#d4761f", F: "#2aa36b", Cl: "#36a159", Br: "#995c2e", I: "#7a47b5" };

const colourOf = (type: string) => FAMILY[splitType(type).family] ?? MUTED;
const elementColour = (el: string) => ELEMENT[el] ?? "#8a9099";

/** 0 before `from`, 1 after `to`, and a smooth ride in between. */
export function ease(t: number, from: number, to: number): number {
  if (to <= from) throw new Error(`ease needs from < to, got ${from} and ${to}`);
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/** 0 outside the window and 1 inside it, with `edge` seconds of fade at each end. */
export function window_(t: number, from: number, to: number, edge = 0.4): number {
  return Math.min(ease(t, from, from + edge), 1 - ease(t, to - edge, to));
}

export interface Scene {
  name: string;
  from: number;
  to: number;
}

/** How long each part of the film lasts. A molecule with more beads gets a longer bead-by-bead part. */
export function scenes(beads: number): Scene[] {
  const perBead = Math.min(1.4, Math.max(0.45, 7 / Math.max(1, beads)));
  const show = Math.min(9, Math.max(3, beads * perBead));
  const list: [string, number][] = [
    ["title", 3.4],
    ["atoms", 4.2],
    ["beads", show],
    ["model", 4.6],
    ["numbers", 4.4],
    ["end", 2.6],
  ];
  let at = 0;
  return list.map(([name, length]) => {
    const scene = { name, from: at, to: at + length };
    at += length;
    return scene;
  });
}

/** The whole film in seconds, between 22 and 30 for every molecule. */
export function duration(beads: number): number {
  const list = scenes(beads);
  return list[list.length - 1].to;
}

function text(ctx: Ctx, s: string, x: number, y: number, size: number, colour = INK, weight = "400", align: CanvasTextAlign = "left") {
  ctx.font = `${weight} ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(s, x, y);
}

function disc(ctx: Ctx, x: number, y: number, r: number, fill?: string, stroke?: string, width = 2) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function bar(ctx: Ctx, x: number, y: number, w: number, h: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

/** Everything the film needs about the molecule, worked out once. */
export interface Film {
  molecule: MoleculeResult;
  scenes: Scene[];
  duration: number;
  points: Point[];
  centres: Point[];
  /** the scale from the drawing to nanometres, so bead sizes are the real ones */
  perNm: number;
  /** how far the picture steps back while the beads, drawn at their real size, grow */
  zoom: number;
  frames: number;
  source: string;
}

/** Gets a molecule ready to be filmed: where every atom sits on the screen and where its bead sits. */
export function film(analysis: Analysis, which = 0): Film {
  const molecule = analysis.molecules[which];
  if (!molecule) throw new Error(`the analysis has no molecule ${which}`);
  if (!molecule.beads.length) throw new Error(`${molecule.name}: there are no beads to film`);
  const flat = molecule.xyz.length === molecule.chem.atoms.length ? project(molecule.xyz) : springLayout(molecule.chem);
  const box = { w: WIDTH - 360, h: HEIGHT - 260 };
  const points = fit(flat, box.w, box.h, 60).map(([x, y]) => [x + 180, y + 150] as Point);
  const centres = molecule.beads.map((bead) => {
    const list = bead.atoms.length ? bead.atoms : (bead.centreOf ?? []).flatMap((i) => molecule.beads[i].atoms);
    if (!list.length) throw new Error(`${molecule.name}: bead ${bead.type} has no atoms to sit on`);
    return [list.reduce((t, a) => t + points[a][0], 0) / list.length, list.reduce((t, a) => t + points[a][1], 0) / list.length] as Point;
  });
  // the picture is in Angstrom; a Martini bead is given in nanometres
  const spread = Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0]));
  const wide = molecule.xyz.length ? Math.max(...molecule.xyz.map((p) => p[0])) - Math.min(...molecule.xyz.map((p) => p[0])) : 0;
  const perNm = wide > 1 ? (spread / wide) * 10 : 46;
  const list = scenes(molecule.beads.length);
  const total = list[list.length - 1].to;
  // the beads are drawn at the size they really have, so the picture has to make room for them
  const widest = Math.max(...molecule.beads.map((b) => beadRadius(b.type))) * perNm;
  const reach = Math.max(
    ...centres.map((c, k) => Math.max(Math.abs(c[0] - WIDTH / 2), Math.abs(c[1] - (HEIGHT - 60) / 2)) + 0.72 * beadRadius(molecule.beads[k].type) * perNm),
  );
  const zoom = Math.min(1, Math.min((WIDTH / 2 - 30) / reach, (HEIGHT / 2 - 80) / reach, HEIGHT / 2.2 / widest));
  return { molecule, scenes: list, duration: total, points, centres, perNm, zoom, frames: Math.round(total * FPS), source: analysis.file.name.split(/[\\/]/).pop() ?? "" };
}

/** The scene a moment belongs to. */
export function sceneAt(f: Film, t: number): Scene {
  return f.scenes.find((s) => t < s.to) ?? f.scenes[f.scenes.length - 1];
}

function background(ctx: Ctx) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function head(ctx: Ctx, f: Film, alpha: number) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  text(ctx, f.molecule.name, 64, 78, 34, INK, "600");
  text(ctx, `${f.molecule.formula} · ${f.molecule.chem.atoms.length} heavy atoms`, 64, 106, 17, MUTED);
  text(ctx, "BeadLens", WIDTH - 64, 78, 20, ACCENT, "600", "right");
  text(ctx, "Martini 3", WIDTH - 64, 104, 15, MUTED, "400", "right");
  ctx.globalAlpha = 1;
}

function caption(ctx: Ctx, line: string, under: string, alpha: number) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  text(ctx, line, WIDTH / 2, HEIGHT - 74, 25, INK, "500", "center");
  if (under) text(ctx, under, WIDTH / 2, HEIGHT - 44, 16, MUTED, "400", "center");
  ctx.globalAlpha = 1;
}

/** The molecule itself: bonds, atoms, and the halos of the beads that have already formed. */
function structure(ctx: Ctx, f: Film, t: number, opt: { atoms: number; bonds: number; halos: number[]; labels: number[]; pull: number; spheres: number; zoom: number }) {
  const { molecule: m, points, centres } = f;
  const eye: Point = [WIDTH / 2, (HEIGHT - 60) / 2];
  const zoomed = (p: Point): Point => [eye[0] + (p[0] - eye[0]) * opt.zoom, eye[1] + (p[1] - eye[1]) * opt.zoom];
  const seat = (k: number) => zoomed(centres[k]);
  const at = (i: number): Point => {
    const home = m.beads.findIndex((b) => b.atoms.includes(i));
    const p = opt.pull > 0 && home >= 0 ? ([points[i][0] + (centres[home][0] - points[i][0]) * opt.pull, points[i][1] + (centres[home][1] - points[i][1]) * opt.pull] as Point) : points[i];
    return zoomed(p);
  };
  // the halo of each bead
  m.beads.forEach((bead, k) => {
    const grown = opt.halos[k] ?? 0;
    if (grown <= 0.01 || !bead.atoms.length) return;
    const colour = colourOf(bead.type);
    ctx.globalAlpha = 0.22 * grown * (1 - 0.72 * opt.spheres);
    const inside = m.chem.bonds.filter(([a, b]) => bead.atoms.includes(a) && bead.atoms.includes(b));
    const pairs = inside.length ? inside : bead.atoms.flatMap((a, i) => bead.atoms.slice(i + 1).map((b) => [a, b] as [number, number]));
    ctx.strokeStyle = colour;
    ctx.lineCap = "round";
    ctx.lineWidth = 34 * grown * opt.zoom;
    for (const [a, b] of pairs) {
      ctx.beginPath();
      ctx.moveTo(...at(a));
      ctx.lineTo(...at(b));
      ctx.stroke();
    }
    for (const a of bead.atoms) disc(ctx, ...at(a), 17 * grown * opt.zoom, colour);
    ctx.globalAlpha = 1;
    ctx.globalAlpha = 1;
  });
  // the bonds
  if (opt.bonds > 0.01) {
    ctx.lineCap = "round";
    m.chem.bonds.forEach(([i, j], k) => {
      const part = Math.min(1, Math.max(0, opt.bonds * m.chem.bonds.length - k));
      if (part <= 0) return;
      const [x1, y1] = at(i);
      const [x2, y2] = at(j);
      ctx.globalAlpha = 0.85 * Math.min(1, opt.atoms);
      ctx.strokeStyle = "#4a4f57";
      ctx.lineWidth = (m.chem.order[k] > 1 ? 4.2 : 2.6) * opt.zoom;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + (x2 - x1) * part, y1 + (y2 - y1) * part);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  // the atoms
  if (opt.atoms > 0.01) {
    m.chem.atoms.forEach((atom, i) => {
      const born = Math.min(1, Math.max(0, opt.atoms * m.chem.atoms.length * 1.4 - i));
      if (born <= 0) return;
      ctx.globalAlpha = Math.min(1, opt.atoms) * born;
      const [x, y] = at(i);
      disc(ctx, x, y, 11 * born * opt.zoom, "#ffffff", elementColour(atom.el), 2.4 * opt.zoom);
      if (atom.el !== "C") text(ctx, atom.el, x, y + 4.5 * opt.zoom, 13 * opt.zoom, elementColour(atom.el), "600", "center");
      ctx.globalAlpha = 1;
    });
  }
  // the beads as they stand in the model
  if (opt.spheres > 0.01) {
    m.beads.forEach((bead, k) => {
      const grown = opt.spheres * (opt.halos[k] ?? 1);
      if (grown <= 0.01) return;
      const colour = colourOf(bead.type);
      const r = beadRadius(bead.type) * f.perNm * opt.zoom * grown;
      ctx.globalAlpha = 0.05 * grown;
      disc(ctx, ...seat(k), r, colour);
      ctx.globalAlpha = 0.6 * grown;
      disc(ctx, ...seat(k), r, undefined, colour, 3.2);
      ctx.globalAlpha = 0.85 * grown;
      disc(ctx, ...seat(k), 6 * grown, colour);
      ctx.globalAlpha = 1;
    });
  }
  // the labels
  m.beads.forEach((bead, k) => {
    const shown = opt.labels[k] ?? 0;
    if (shown <= 0.01) return;
    const colour = colourOf(bead.type);
    const [x, y] = seat(k);
    ctx.globalAlpha = shown;
    ctx.font = `600 17px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    const w = ctx.measureText(bead.type).width + 14;
    ctx.fillStyle = PAPER;
    ctx.globalAlpha = 0.86 * shown;
    ctx.fillRect(x - w / 2, y - 13, w, 26);
    ctx.globalAlpha = shown;
    text(ctx, bead.type, x, y + 6, 17, colour, "600", "center");
    ctx.globalAlpha = 1;
  });
  void t;
}

/** Draws the whole frame at time t (seconds). The context is left as it was found. */
export function draw(ctx: Ctx, f: Film, t: number): void {
  const m = f.molecule;
  const beads = m.beads.length;
  const scene = (name: string) => {
    const s = f.scenes.find((x) => x.name === name);
    if (!s) throw new Error(`the film has no scene called ${name}`);
    return s;
  };
  const title = scene("title");
  const atoms = scene("atoms");
  const bead = scene("beads");
  const model = scene("model");
  const numbers = scene("numbers");
  const end = scene("end");

  ctx.save();
  background(ctx);

  // the title card fades out as the atoms arrive
  const opening = 1 - ease(t, title.to - 0.9, title.to);
  if (opening > 0.01) {
    ctx.globalAlpha = opening;
    const rise = ease(t, 0.15, 1.1);
    text(ctx, m.name, WIDTH / 2, HEIGHT / 2 - 34 + (1 - rise) * 26, 58, INK, "600", "center");
    ctx.globalAlpha = opening * ease(t, 0.7, 1.5);
    text(ctx, `${m.formula} · ${m.chem.atoms.length} heavy atoms`, WIDTH / 2, HEIGHT / 2 + 10, 24, MUTED, "400", "center");
    ctx.globalAlpha = opening * ease(t, 1.3, 2.1);
    text(ctx, "atoms to Martini 3 beads", WIDTH / 2, HEIGHT / 2 + 66, 27, ACCENT, "500", "center");
    ctx.globalAlpha = opening * ease(t, 1.9, 2.6);
    text(ctx, "BeadLens", WIDTH / 2, HEIGHT / 2 + 112, 17, MUTED, "400", "center");
    ctx.globalAlpha = 1;
  }

  const showing = ease(t, title.to - 0.7, title.to + 0.3);
  if (showing > 0.01 && t < numbers.from) {
    head(ctx, f, showing * (1 - ease(t, numbers.from - 0.5, numbers.from)));
    const grow = (k: number) => {
      const each = (bead.to - bead.from - 0.6) / beads;
      return ease(t, bead.from + 0.3 + k * each, bead.from + 0.3 + k * each + Math.min(0.5, each));
    };
    const halos = m.beads.map((_, k) => Math.max(grow(k), ease(t, model.from, model.from + 0.5)));
    const labels = m.beads.map((_, k) => grow(k));
    const stepped = ease(t, model.from + 1, model.from + 2.6);
    structure(ctx, f, t, {
      atoms: showing * (1 - 0.6 * ease(t, model.from + 1.4, model.from + 2.8)),
      bonds: ease(t, atoms.from, atoms.from + 1.8),
      halos,
      labels: labels.map((x, k) => Math.max(x, ease(t, model.from + 1.6, model.from + 2.6) * (halos[k] > 0 ? 1 : 0))),
      pull: 0.45 * stepped,
      spheres: ease(t, model.from + 1.2, model.from + 2.6),
      zoom: 1 - (1 - f.zoom) * stepped,
    });

    // what the caption says depends on where in the film we are
    if (t < atoms.to) {
      caption(ctx, `${m.chem.atoms.length} heavy atoms, ${m.chem.bonds.length} bonds`, "hydrogens come along with the atom they sit on", window_(t, atoms.from + 0.4, atoms.to + 0.2));
    } else if (t < bead.to) {
      const each = (bead.to - bead.from - 0.6) / beads;
      const k = Math.min(beads - 1, Math.max(0, Math.floor((t - bead.from - 0.3) / each)));
      const detail = m.detail[k];
      const why =
        m.origin === "published"
          ? `from the published model${m.match ? ` of ${m.match.id}` : ""}`
          : detail?.votes[0]?.evidence[0]
            ? `like ${detail.votes[0].evidence[0].name || detail.votes[0].evidence[0].id} · ${Math.round(100 * detail.votes[0].evidence[0].similarity)}% alike`
            : "no close example in the published models";
      caption(ctx, `${beadName(m.beads[k], k, m.chem)} is ${m.beads[k].type}`, why, window_(t, bead.from + 0.3 + k * each, bead.from + 0.3 + (k + 1) * each, 0.18));
    } else {
      const sizes = m.beads.map((b) => (b.type.startsWith("S") ? "S" : b.type.startsWith("T") ? "T" : "R"));
      const count = (s: string) => sizes.filter((x) => x === s).length;
      const parts = (["R", "S", "T"] as const).filter((s) => count(s)).map((s) => `${count(s)} ${s}`);
      caption(ctx, `${beads} beads: ${parts.join(", ")}`, "drawn at the size they really have · R takes 4 heavy atoms, S three, T two", window_(t, model.from + 1.8, model.to + 0.2));
    }
  }

  // the numbers
  const shownNumbers = window_(t, numbers.from, numbers.to + 0.2, 0.5);
  if (shownNumbers > 0.01) {
    ctx.globalAlpha = shownNumbers;
    text(ctx, "Does the coarse-grained molecule still have the same shape?", WIDTH / 2, 150, 28, INK, "500", "center");
    const rows: [string, number | null, number | null, string][] = [
      ["surface", m.sasaAA, m.sasaCG, "nm²"],
      ["radius of gyration", m.rgAA, m.rgCG, "nm"],
    ];
    rows.forEach(([label, aa, cg, unit], i) => {
      const y = 262 + i * 168;
      text(ctx, label, 190, y - 28, 20, MUTED);
      const top = Math.max(aa ?? 0, cg ?? 0) || 1;
      const grow = ease(t, numbers.from + 0.4 + i * 0.35, numbers.from + 1.6 + i * 0.35);
      [
        ["atoms", aa, "#8a9099"],
        ["beads", cg, ACCENT],
      ].forEach(([name, value, colour], j) => {
        const v = typeof value === "number" ? value : 0;
        const yy = y + (j as number) * 46;
        text(ctx, name as string, 190, yy + 22, 17, MUTED);
        ctx.globalAlpha = shownNumbers * 0.18;
        bar(ctx, 300, yy, 640, 30, LINE);
        ctx.globalAlpha = shownNumbers;
        bar(ctx, 300, yy, 640 * (v / top) * grow, 30, colour as string);
        text(ctx, typeof value === "number" ? `${value.toFixed(value < 1 ? 3 : 2)} ${unit}` : "not measured", 960, yy + 22, 20, INK, "500");
      });
      if (typeof aa === "number" && typeof cg === "number" && aa > 0) {
        const off = (100 * (cg - aa)) / aa;
        ctx.globalAlpha = shownNumbers * ease(t, numbers.from + 1.6 + i * 0.35, numbers.from + 2.1 + i * 0.35);
        text(ctx, `${off >= 0 ? "+" : ""}${off.toFixed(1)}%`, 1140, y + 36, 24, Math.abs(off) < 10 ? "#00a98a" : "#f5731f", "600");
        ctx.globalAlpha = shownNumbers;
      }
    });
    text(ctx, "surfaces with a 0.191 nm probe, the radius of Martini water", WIDTH / 2, HEIGHT - 66, 16, MUTED, "400", "center");
    ctx.globalAlpha = 1;
  }

  // the end card
  const closing = window_(t, end.from, f.duration + 0.5, 0.5);
  if (closing > 0.01) {
    ctx.globalAlpha = closing;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    text(ctx, m.origin === "published" ? "This model is published" : "Worked out by BeadLens", WIDTH / 2, HEIGHT / 2 - 26, 40, INK, "600", "center");
    text(
      ctx,
      m.origin === "published" ? (m.match?.cite ?? "") : "index, mapping, topology and coordinates in one download",
      WIDTH / 2,
      HEIGHT / 2 + 22,
      21,
      MUTED,
      "400",
      "center",
    );
    text(ctx, "BeadLens", WIDTH / 2, HEIGHT / 2 + 84, 20, ACCENT, "600", "center");
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
