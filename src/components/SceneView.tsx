/** Beads and the atoms that came out of them, rendered with analytical WebGL2 ray-casting (Canvas2D fallback). Lengths are nm. */
import { ChevronLeft, ChevronRight, Droplets, Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { boxCorners } from "../lib/backmap/box";
import type { Scene } from "../lib/backmap/job";
import { FAMILY, familyColour } from "../lib/colours";
import { pour, POUR } from "../lib/menu";
import { nicheView } from "../lib/niche";
import { rails } from "../lib/rails";
import { fitZoom, createWebGLRenderer, hexToRgb, MAX_OCCLUDERS, projectParams, studioBeadColor, studioElementColor, type RenderFrameData, type WebGL2MolecularRenderer } from "../lib/render3d";
import { atomRadius, beadRadius, blend, bondsAmong, boxFits, ease, elementColour, moleculeColour, moleculesOf, shown, span, turned } from "../lib/scene3d";
import { cx, FOCUS, IconButton } from "./ui";

/** Points the picture draws at most; beyond that one molecule in so many is shown, and the page says so. */
const BUDGET = 60000;
const START = { yaw: 0.6, pitch: 0.32, zoom: 1 };
/** nm added to the reach of a molecule shown on its own */
const SINGLE_PAD = 0.14;
/** ms the atoms take to come out of their beads once they are placed */
const REVEAL = 1500;
/** radians/sec gentle hero rotation until the user interacts */
const AUTO_ROTATE_SPEED = 0.22;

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

/** A high-resolution lit ball in one colour, drawn once for the Canvas2D fallback. */
function sprite(colour: string): HTMLCanvasElement {
  let ball = sprites.get(colour);
  if (ball) return ball;
  ball = document.createElement("canvas");
  ball.width = ball.height = 128;
  const g = ball.getContext("2d");
  if (!g) throw new Error("this browser gives no 2D canvas to draw the beads on");
  const shade = g.createRadialGradient(44, 38, 4, 64, 64, 62);
  shade.addColorStop(0, blend(colour, "#ffffff", 0.72));
  shade.addColorStop(0.28, blend(colour, "#ffffff", 0.18));
  shade.addColorStop(0.58, colour);
  shade.addColorStop(1, blend(colour, "#000000", 0.44));
  g.fillStyle = shade;
  g.beginPath();
  g.arc(64, 64, 62, 0, 2 * Math.PI);
  g.fill();
  sprites.set(colour, ball);
  return ball;
}

function buildFrameData(
  width: number,
  height: number,
  pixel: number,
  scene: Scene,
  view: View,
  mix: number,
  picked: Picked,
  dark: boolean,
  isSingle: boolean,
  marked: number | null,
): RenderFrameData {
  const { beads, atoms } = scene;
  const e = atoms ? ease(mix) : 0;
  const m = turned(view.yaw, view.pitch);
  const [mx, my, mz] = picked.middle;
  const proj = projectParams(width, height, picked.reach, view.zoom);
  const bg = hexToRgb(dark ? "#0a2227" : "#fbfaf4");

  const nb = picked.beads.length;
  const na = atoms && e > 0.02 ? picked.atoms.length : 0;
  const beadCount = beads.positions.length / 3;
  const bp = beads.positions;

  const bcx = new Float32Array(beadCount);
  const bcy = new Float32Array(beadCount);
  const bcz = new Float32Array(beadCount);
  for (let k = 0; k < nb; k++) {
    const b = picked.beads[k];
    const x = bp[3 * b] - mx;
    const y = bp[3 * b + 1] - my;
    const z = bp[3 * b + 2] - mz;
    bcx[b] = m[0] * x + m[1] * y + m[2] * z;
    bcy[b] = m[3] * x + m[4] * y + m[5] * z;
    bcz[b] = m[6] * x + m[7] * y + m[8] * z;
  }

  const atomCount = atoms ? atoms.positions.length / 3 : 0;
  const acx = new Float32Array(na ? atomCount : 0);
  const acy = new Float32Array(na ? atomCount : 0);
  const acz = new Float32Array(na ? atomCount : 0);
  if (atoms && na) {
    const ap = atoms.positions;
    for (let k = 0; k < na; k++) {
      const a = picked.atoms[k];
      const b = atoms.bead[a];
      const x = bp[3 * b] + (ap[3 * a] - bp[3 * b]) * e - mx;
      const y = bp[3 * b + 1] + (ap[3 * a + 1] - bp[3 * b + 1]) * e - my;
      const z = bp[3 * b + 2] + (ap[3 * a + 2] - bp[3 * b + 2]) * e - mz;
      acx[a] = m[0] * x + m[1] * y + m[2] * z;
      acy[a] = m[3] * x + m[4] * y + m[5] * z;
      acz[a] = m[6] * x + m[7] * y + m[8] * z;
    }
  }

  const rgbCache = new Map<string, [number, number, number]>();
  const rgbOf = (hex: string): [number, number, number] => {
    let v = rgbCache.get(hex);
    if (!v) rgbCache.set(hex, (v = hexToRgb(hex)));
    return v;
  };
  const carbonOf = (bead: number) =>
    picked.byMolecule ? moleculeColour(beads.molecule[bead], dark) : isSingle ? studioElementColor(6, dark) : elementColour(6, dark);
  const hydrogenCache = new Map<string, string>();
  const hydrogenOf = (bead: number) => {
    if (!picked.byMolecule) return isSingle ? studioElementColor(1, dark) : elementColour(1, dark);
    const carbon = carbonOf(bead);
    let c = hydrogenCache.get(carbon);
    if (!c) hydrogenCache.set(carbon, (c = blend(carbon, "#ffffff", dark ? 0.6 : 0.68)));
    return c;
  };
  // with one bead marked, the others and their atoms step back towards the ground
  const ground = dark ? "#0d2a30" : "#fbfaf4";
  const aside = (bead: number, hex: string) => (marked === null || bead === marked ? hex : blend(hex, ground, 0.72));
  const atomHex = (a: number) => aside(atoms!.bead[a], ownHex(a));
  const ownHex = (a: number) => {
    const el = atoms!.element[a];
    if (el === 6) return carbonOf(atoms!.bead[a]);
    if (el === 1) return hydrogenOf(atoms!.bead[a]);
    return isSingle ? studioElementColor(el, dark) : elementColour(el, dark);
  };
  const beadHex = (b: number) => {
    const isLost = beads.molecule[b] < 0;
    return aside(b, studioBeadColor(beads.types?.[b], beads.element[b], beads.water[b] === 1, isLost, carbonOf(b), dark));
  };

  // Opaque spheres: solid beads when e <= 0.04, atoms when e > 0.04
  const solidBeads = e <= 0.04;
  const opaqueSphereCount = solidBeads ? nb : na;
  const opaqueSpheres = new Float32Array(opaqueSphereCount * 8);
  if (solidBeads) {
    for (let k = 0; k < nb; k++) {
      const b = picked.beads[k];
      const [cr, cg, cb] = rgbOf(beadHex(b));
      const o = k * 8;
      opaqueSpheres[o] = bcx[b];
      opaqueSpheres[o + 1] = bcy[b];
      opaqueSpheres[o + 2] = bcz[b];
      opaqueSpheres[o + 3] = beadRadius(beads.heavy[b]);
      opaqueSpheres[o + 4] = cr;
      opaqueSpheres[o + 5] = cg;
      opaqueSpheres[o + 6] = cb;
      opaqueSpheres[o + 7] = 0.92;
    }
  } else if (atoms) {
    const atomScale = Math.min(1, 0.35 + 0.65 * Math.min(1, (e - 0.02) * 3.0));
    for (let k = 0; k < na; k++) {
      const a = picked.atoms[k];
      const el = atoms.element[a];
      const r = (isSingle ? (el === 1 ? 0.044 : 0.068) : atomRadius(el)) * atomScale;
      const [cr, cg, cb] = rgbOf(atomHex(a));
      const o = k * 8;
      opaqueSpheres[o] = acx[a];
      opaqueSpheres[o + 1] = acy[a];
      opaqueSpheres[o + 2] = acz[a];
      opaqueSpheres[o + 3] = r;
      opaqueSpheres[o + 4] = cr;
      opaqueSpheres[o + 5] = cg;
      opaqueSpheres[o + 6] = cb;
      opaqueSpheres[o + 7] = isSingle ? 1.0 : 0.85;
    }
  }

  // Cylinders: bead bonds when solid, split-color atom bonds when atoms are visible
  const showBeadBonds = solidBeads;
  const showAtomBonds = !solidBeads && atoms !== null && e > 0.04;
  const cylinderCount = showBeadBonds ? picked.beadBonds.length / 2 : showAtomBonds ? picked.atomBonds.length / 2 : 0;
  const cylinders = new Float32Array(cylinderCount * 13);
  if (showBeadBonds) {
    const r = isSingle ? 0.048 : 0.038;
    for (let k = 0; k < cylinderCount; k++) {
      const p = picked.beadBonds[2 * k];
      const q = picked.beadBonds[2 * k + 1];
      const [ar, ag, ab] = rgbOf(beadHex(p));
      const [br, bg_, bb] = rgbOf(beadHex(q));
      const o = k * 13;
      cylinders[o] = bcx[p];
      cylinders[o + 1] = bcy[p];
      cylinders[o + 2] = bcz[p];
      cylinders[o + 3] = bcx[q];
      cylinders[o + 4] = bcy[q];
      cylinders[o + 5] = bcz[q];
      cylinders[o + 6] = r;
      cylinders[o + 7] = ar;
      cylinders[o + 8] = ag;
      cylinders[o + 9] = ab;
      cylinders[o + 10] = br;
      cylinders[o + 11] = bg_;
      cylinders[o + 12] = bb;
    }
  } else if (showAtomBonds) {
    const r = (isSingle ? 0.025 : 0.016) * Math.min(1, e * 1.4);
    for (let k = 0; k < cylinderCount; k++) {
      const p = picked.atomBonds[2 * k];
      const q = picked.atomBonds[2 * k + 1];
      const [ar, ag, ab] = rgbOf(atomHex(p));
      const [br, bg_, bb] = rgbOf(atomHex(q));
      const o = k * 13;
      cylinders[o] = acx[p];
      cylinders[o + 1] = acy[p];
      cylinders[o + 2] = acz[p];
      cylinders[o + 3] = acx[q];
      cylinders[o + 4] = acy[q];
      cylinders[o + 5] = acz[q];
      cylinders[o + 6] = r;
      cylinders[o + 7] = ar;
      cylinders[o + 8] = ag;
      cylinders[o + 9] = ab;
      cylinders[o + 10] = br;
      cylinders[o + 11] = bg_;
      cylinders[o + 12] = bb;
    }
  }

  // Translucent Fresnel glass Martini 3 bead shells (back-to-front sorted) when e > 0.04
  const glassBeadCount = !solidBeads ? nb : 0;
  const glassBeads = new Float32Array(glassBeadCount * 8);
  if (glassBeadCount > 0) {
    const sorted = new Uint32Array(nb);
    for (let k = 0; k < nb; k++) sorted[k] = picked.beads[k];
    sorted.sort((p, q) => bcz[p] - bcz[q]);
    const alphaScale = 0.92 + (0.34 - 0.92) * e;
    for (let k = 0; k < nb; k++) {
      const b = sorted[k];
      const isLost = beads.molecule[b] < 0;
      const [cr, cg, cb] = rgbOf(beadHex(b));
      const o = k * 8;
      glassBeads[o] = bcx[b];
      glassBeads[o + 1] = bcy[b];
      glassBeads[o + 2] = bcz[b];
      glassBeads[o + 3] = beadRadius(beads.heavy[b]);
      glassBeads[o + 4] = cr;
      glassBeads[o + 5] = cg;
      glassBeads[o + 6] = cb;
      glassBeads[o + 7] = isLost ? Math.max(0.82, alphaScale) : marked === null ? alphaScale : b === marked ? Math.min(1, 1.5 * alphaScale) : 0.35 * alphaScale;
    }
  }

  // Periodic box wireframe segments (only for multi-molecule periodic systems, never single-molecule studio views)
  const showBox = !picked.isAlone && !isSingle && boxFits(scene.box, picked.reach);
  let boxSegments = new Float32Array(0);
  let boxSegmentCount = 0;
  if (showBox) {
    const raw = boxCorners(scene.box);
    const corner = (i: number): [number, number, number] => {
      const x = raw[i][0] - mx;
      const y = raw[i][1] - my;
      const z = raw[i][2] - mz;
      return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
    };
    const pts: number[] = [];
    for (let i = 0; i < 8; i++) {
      for (const bit of [1, 2, 4]) {
        if (i & bit) continue;
        const p = corner(i);
        const q = corner(i | bit);
        pts.push(p[0], p[1], p[2], q[0], q[1], q[2]);
      }
    }
    boxSegments = Float32Array.from(pts);
    boxSegmentCount = pts.length / 6;
  }

  // Pack sphere occluders for analytical Ambient Occlusion on single-molecule views
  let occluders: Float32Array | undefined;
  let occluderCount = 0;
  if (isSingle && opaqueSphereCount > 0 && opaqueSphereCount <= MAX_OCCLUDERS) {
    occluders = new Float32Array(opaqueSphereCount * 4);
    for (let k = 0; k < opaqueSphereCount; k++) {
      const src = k * 8;
      const dst = k * 4;
      occluders[dst] = opaqueSpheres[src];
      occluders[dst + 1] = opaqueSpheres[src + 1];
      occluders[dst + 2] = opaqueSpheres[src + 2];
      occluders[dst + 3] = opaqueSpheres[src + 3];
    }
    occluderCount = opaqueSphereCount;
  }

  return {
    width,
    height,
    pixel,
    proj,
    reach: picked.reach,
    dark,
    bg,
    mix: e,
    showShadow: !showBox && isSingle,
    opaqueSpheres,
    opaqueSphereCount,
    cylinders,
    cylinderCount,
    glassBeads,
    glassBeadCount,
    boxSegments,
    boxSegmentCount,
    occluders,
    occluderCount,
  };
}

/** Upgraded Canvas2D fallback when WebGL2 is unavailable: 128px studio spheres, split-color bonds, translucent Martini shells. */
function paint2D(ctx: CanvasRenderingContext2D, width: number, height: number, pixel: number, scene: Scene, view: View, mix: number, picked: Picked, dark: boolean, isSingle: boolean, marked: number | null) {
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

  const total = nb + na + nbb + nab;
  const depth = new Float32Array(total);
  for (let k = 0; k < nb; k++) depth[k] = bz[picked.beads[k]];
  for (let k = 0; k < na; k++) depth[nb + k] = az[picked.atoms[k]];
  for (let k = 0; k < nbb; k++) depth[nb + na + k] = (bz[picked.beadBonds[2 * k]] + bz[picked.beadBonds[2 * k + 1]]) / 2;
  for (let k = 0; k < nab; k++) depth[nb + na + nbb + k] = (az[picked.atomBonds[2 * k]] + az[picked.atomBonds[2 * k + 1]]) / 2 - 0.001;
  const order = new Uint32Array(total);
  for (let k = 0; k < total; k++) order[k] = k;
  order.sort((p, q) => depth[p] - depth[q]);

  if (!picked.isAlone && !isSingle && boxFits(scene.box, picked.reach)) {
    const raw = boxCorners(scene.box);
    const corner = (i: number) => {
      const [x, y, z] = [raw[i][0] - mx, raw[i][1] - my, raw[i][2] - mz];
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

  const aside = (bead: number) => (marked === null || bead === marked ? 1 : 0.28);
  const fog = (z: number) => 0.48 + 0.52 * Math.min(1, Math.max(0, (z + picked.reach) / (2 * picked.reach)));
  const atomsShow = Math.min(1, Math.max(0, (e - 0.02) * 2.4));
  const carbonOf = (bead: number) =>
    picked.byMolecule ? moleculeColour(beads.molecule[bead], dark) : isSingle ? studioElementColor(6, dark) : elementColour(6, dark);
  const hydrogens = new Map<string, string>();
  const hydrogenOf = (bead: number) => {
    if (!picked.byMolecule) return isSingle ? studioElementColor(1, dark) : elementColour(1, dark);
    const carbon = carbonOf(bead);
    let colour = hydrogens.get(carbon);
    if (!colour) hydrogens.set(carbon, (colour = blend(carbon, "#ffffff", dark ? 0.6 : 0.68)));
    return colour;
  };
  const atomCol = (a: number) => {
    const el = atoms!.element[a];
    return el === 6 ? carbonOf(atoms!.bead[a]) : el === 1 ? hydrogenOf(atoms!.bead[a]) : isSingle ? studioElementColor(el, dark) : elementColour(el, dark);
  };
  ctx.lineCap = "round";
  for (let k = 0; k < total; k++) {
    const item = order[k];
    if (item < nb) {
      const b = picked.beads[item];
      const isLost = beads.molecule[b] < 0;
      const colour = studioBeadColor(beads.types?.[b], beads.element[b], beads.water[b] === 1, isLost, carbonOf(b), dark);
      const r = Math.max(1.5 * pixel, beadRadius(beads.heavy[b]) * unit * bs[b]);
      const f = fog(bz[b]) * aside(b);
      ctx.globalAlpha = f * (isLost ? 0.9 : 1 - 0.82 * e);
      ctx.drawImage(sprite(colour), bx[b] - r, by[b] - r, 2 * r, 2 * r);
      if (e > 0.15 && !isLost) {
        ctx.globalAlpha = f * Math.min(0.6, 0.25 + 0.35 * (1 - e));
        ctx.strokeStyle = dark ? blend(colour, "#ffffff", 0.35) : blend(colour, "#000000", 0.25);
        ctx.lineWidth = Math.max(pixel, 1.15 * pixel);
        ctx.beginPath();
        ctx.arc(bx[b], by[b], r, 0, 2 * Math.PI);
        ctx.stroke();
      }
    } else if (item < nb + na) {
      const a = picked.atoms[item - nb];
      const element = atoms!.element[a];
      const r = Math.max(pixel, (isSingle ? (element === 1 ? 0.044 : 0.068) : atomRadius(element)) * unit * as[a]);
      ctx.globalAlpha = fog(az[a]) * atomsShow * aside(atoms!.bead[a]);
      ctx.drawImage(sprite(atomCol(a)), ax[a] - r, ay[a] - r, 2 * r, 2 * r);
    } else if (item < nb + na + nbb) {
      const [p, q] = [picked.beadBonds[2 * (item - nb - na)], picked.beadBonds[2 * (item - nb - na) + 1]];
      ctx.globalAlpha = fog(depth[item]) * (1 - e) * 0.9;
      ctx.strokeStyle = dark ? "#7f8a79" : "#8d9788";
      ctx.lineWidth = Math.max(1.5 * pixel, 0.075 * unit * bs[p]);
      ctx.beginPath();
      ctx.moveTo(bx[p], by[p]);
      ctx.lineTo(bx[q], by[q]);
      ctx.stroke();
    } else {
      const [p, q] = [picked.atomBonds[2 * (item - nb - na - nbb)], picked.atomBonds[2 * (item - nb - na - nbb) + 1]];
      const grad = ctx.createLinearGradient(ax[p], ay[p], ax[q], ay[q]);
      grad.addColorStop(0, atomCol(p));
      grad.addColorStop(0.48, atomCol(p));
      grad.addColorStop(0.52, atomCol(q));
      grad.addColorStop(1, atomCol(q));
      ctx.globalAlpha = fog(depth[item]) * atomsShow * 0.95 * Math.min(aside(atoms!.bead[p]), aside(atoms!.bead[q]));
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1.5 * pixel, (isSingle ? 0.044 : 0.03) * unit * as[p]);
      ctx.beginPath();
      ctx.moveTo(ax[p], ay[p]);
      ctx.lineTo(ax[q], ay[q]);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** The strip that the labels of a figure take above and below the molecule, px. */
const LABEL_ROOM = 64;

/** Where every bead stands on a stage of this size, px, with its radius there: the same camera as the renderer's. */
export function stageSpots(scene: Scene, view: View, size: { width: number; height: number }, picked: { middle: readonly number[]; reach: number }): { x: number; y: number; r: number }[] {
  const { eye, unit } = projectParams(size.width, size.height, picked.reach, view.zoom);
  const m = turned(view.yaw, view.pitch);
  const { positions, heavy } = scene.beads;
  return Array.from(heavy, (n, i) => {
    const [x, y, z] = [0, 1, 2].map((k) => positions[3 * i + k] - picked.middle[k]);
    const grow = eye / (eye - (m[6] * x + m[7] * y + m[8] * z));
    return { x: size.width / 2 + (m[0] * x + m[1] * y + m[2] * z) * unit * grow, y: size.height / 2 - (m[3] * x + m[4] * y + m[5] * z) * unit * grow, r: beadRadius(n) * unit * grow };
  });
}

/**
 * Interactive 3D molecular viewer.
 * `scene.atoms` is null until backmapping finishes; `show` isolates one molecule.
 */
export function SceneView({
  scene,
  dark,
  show = null,
  compact = false,
  autoRotate = false,
  initialMix,
  stage = "auto",
  bothWays = false,
  marked = null,
  onMark,
}: {
  scene: Scene;
  dark: boolean;
  show?: { molecule: number; ask: number } | null;
  compact?: boolean;
  autoRotate?: boolean;
  initialMix?: number;
  stage?: "auto" | "figure";
  /** a new molecule goes from its atoms to its beads and back once, before it rests at `initialMix` */
  bothWays?: boolean;
  /** this bead stands out, the others step back */
  marked?: number | null;
  /** given, every bead gets its type as a label beside the molecule, and a press on it hands the bead over */
  onMark?: (bead: number) => void;
}) {
  const isFigure = stage === "figure";
  const frame = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WebGL2MolecularRenderer | null>(null);
  const userMovedRef = useRef(false);
  const mixedRef = useRef(false);
  const [engine, setEngine] = useState<"webgl" | "2d">("webgl");
  const [size, setSize] = useState({ width: compact ? 680 : 720, height: isFigure ? 400 : compact ? 340 : 420 });
  const [mix, setMix] = useState(() => (scene.atoms !== null && initialMix !== undefined ? initialMix : 0));
  const [water, setWater] = useState(false);
  const [alone, setAlone] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const mixTo = (value: number) => {
    mixedRef.current = true;
    setMix(value);
  };

  const molecules = useMemo(() => moleculesOf(scene), [scene]);
  const hasWater = useMemo(() => scene.beads.water.some((w) => w === 1), [scene]);
  const hasAtoms = scene.atoms !== null;
  const beadCount = scene.beads.positions.length / 3;
  const isSingle = alone !== null || (!hasWater && molecules.length === 1);
  const defaultView = useMemo<View>(() => {
    const { positions, heavy } = scene.beads;
    if (isFigure) {
      const fitted = nicheView(positions, (i) => beadRadius(heavy[i]), { ...size, pitch: 0.22, wanted: 1.32, pad: SINGLE_PAD });
      if (!onMark) return fitted;
      // a labelled figure does not turn by itself: it fills the stage as it is seen, less a strip for the labels above and below
      const whole = span(positions, Uint32Array.from(heavy, (_, i) => i));
      const spots = stageSpots(scene, fitted, size, { middle: whole.middle, reach: whole.reach + SINGLE_PAD });
      const across = Math.max(...spots.map((p) => Math.abs(p.x - size.width / 2) + p.r));
      const up = Math.max(...spots.map((p) => Math.abs(p.y - size.height / 2) + p.r));
      return { ...fitted, zoom: fitted.zoom * Math.min((size.width / 2 - 24) / across, (size.height / 2 - LABEL_ROOM) / up) };
    }
    const wanted = compact ? { yaw: 0.18, pitch: 0.22, zoom: 1.32 } : { yaw: START.yaw, pitch: START.pitch, zoom: isSingle ? 1.18 : 1 };
    return { ...wanted, zoom: fitZoom(wanted.zoom, size.width, size.height) };
  }, [scene, isFigure, compact, isSingle, size, onMark === undefined]);
  const [view, setView] = useState<View>(defaultView);
  // a view that nobody has turned yet follows the stage when its size changes, so that a narrow stage does not cut the system
  // (one that turns by itself keeps its turn and takes the zoom); on the first screen another molecule starts from its own view
  const untouched = useRef({ view: defaultView, scene });
  useEffect(() => {
    const before = untouched.current;
    untouched.current = { view: defaultView, scene };
    if (isFigure && before.scene !== scene) setView(defaultView);
    else setView((v) => (v === before.view ? defaultView : isFigure && v.zoom === before.view.zoom ? { ...v, zoom: defaultView.zoom } : v));
  }, [defaultView, scene, isFigure]);

  // another system starts from the whole of it
  useEffect(() => setAlone(null), [beadCount, molecules.length]);

  // somebody asked for one molecule: it is shown alone, with its atoms
  const asked = show?.ask;
  useEffect(() => {
    if (!show) return;
    setAlone(show.molecule);
    if (hasAtoms) setMix(initialMix ?? 1);
    // only a new asking counts, not a new object that says the same
  }, [asked]);

  // the atoms come out of their beads once, when they arrive (unless initialMix specifies a steady hybrid state)
  useEffect(() => {
    if (!hasAtoms) {
      setMix(0);
      return;
    }
    const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (initialMix !== undefined) {
      setMix(initialMix);
      if (!bothWays || still) return;
      mixedRef.current = false;
      let next = 0;
      const from = performance.now();
      const go = (now: number) => {
        // whoever takes the slider has it
        if (mixedRef.current) return;
        const t = (now - from) / POUR;
        setMix(pour(t, initialMix));
        if (t < 1) next = requestAnimationFrame(go);
      };
      next = requestAnimationFrame(go);
      return () => cancelAnimationFrame(next);
    }
    if (still) {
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
  }, [hasAtoms, scene.atoms, initialMix, bothWays]);

  // Gentle auto-rotation for hero showcase until user interacts
  useEffect(() => {
    if (!autoRotate) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      if (userMovedRef.current) return;
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      setView((v) => ({ ...v, yaw: v.yaw + AUTO_ROTATE_SPEED * dt }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoRotate]);

  const picked: Picked = useMemo(() => {
    const { beads, atoms, every } = shown(scene, { water: water || molecules.length === 0, only: alone, budget: BUDGET });
    const { middle, reach } = span(scene.beads.positions, beads);
    return {
      beads,
      atoms,
      beadBonds: bondsAmong(scene.beads.bonds, beads, beadCount),
      atomBonds: scene.atoms ? bondsAmong(scene.atoms.bonds, atoms, scene.atoms.positions.length / 3) : new Uint32Array(0),
      middle,
      reach: reach + (isSingle ? SINGLE_PAD : 0.3),
      every,
      isAlone: alone !== null,
      byMolecule: alone === null && molecules.length > 1,
    };
  }, [scene, water, alone, molecules.length, beadCount, isSingle]);

  // Track frame width AND exact height cleanly so canvas never stretches or blurs
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => {
      const width = Math.max(240, Math.round(entry.contentRect.width));
      const measuredH = Math.round(entry.contentRect.height);
      const fallbackH = isFigure
        ? Math.max(380, Math.min(440, Math.round(width * 0.64)))
        : compact
          ? Math.max(330, Math.min(380, Math.round(width * 0.58)))
          : Math.round(Math.max(260, Math.min(0.64 * window.innerHeight, width * (width < 520 ? 0.82 : 0.58))));
      const height = compact && measuredH >= 100 ? measuredH : fallbackH;
      setSize({ width, height });
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [compact, isFigure]);

  // Initialize WebGL2 renderer once when engine === "webgl"
  useEffect(() => {
    if (engine !== "webgl") return;
    const element = canvasRef.current;
    if (!element) return;
    const renderer = createWebGLRenderer(element);
    if (!renderer) {
      setEngine("2d");
      return;
    }
    rendererRef.current = renderer;
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [engine]);

  // Render frame with Hi-DPI supersampling on single-molecule views
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const dpr = window.devicePixelRatio || 1;
    const pixel = isSingle ? Math.min(3, Math.max(2, dpr * 1.5)) : Math.min(2, dpr);
    const [width, height] = [Math.round(size.width * pixel), Math.round(size.height * pixel)];
    if (element.width !== width) element.width = width;
    if (element.height !== height) element.height = height;

    if (engine === "webgl") {
      const renderer = rendererRef.current;
      if (!renderer) return;
      const frameData = buildFrameData(width, height, pixel, scene, view, mix, picked, dark, isSingle, marked);
      renderer.render(frameData, view.zoom);
      return;
    }

    const ctx = element.getContext("2d");
    if (!ctx) return;
    const handle = requestAnimationFrame(() => paint2D(ctx, width, height, pixel, scene, view, mix, picked, dark, isSingle, marked));
    return () => cancelAnimationFrame(handle);
  }, [engine, scene, view, mix, picked, dark, size, isSingle, marked]);

  // pinching on a trackpad zooms; a plain wheel still scrolls the page
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      userMovedRef.current = true;
      setView((v) => ({ ...v, zoom: Math.min(8, Math.max(0.4, v.zoom * Math.exp(-e.deltaY * 0.01))) }));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [engine]);

  const zoom = useCallback((by: number) => {
    userMovedRef.current = true;
    setView((v) => ({ ...v, zoom: Math.min(8, Math.max(0.4, v.zoom * by)) }));
  }, []);
  const turn = useCallback((yaw: number, pitch: number) => {
    userMovedRef.current = true;
    setView((v) => ({ ...v, yaw: v.yaw + yaw, pitch: Math.min(1.5, Math.max(-1.5, v.pitch + pitch)) }));
  }, []);
  const at = alone === null ? -1 : molecules.indexOf(alone);
  const atomCount = scene.atoms ? scene.atoms.positions.length / 3 : 0;

  const presentFamilies = useMemo(() => {
    const types = scene.beads.types;
    if (!isSingle || !types?.length) return [];
    const seen = new Set<keyof typeof FAMILY>();
    for (const t of types) {
      try {
        const fc = familyColour(t);
        const key = (Object.keys(FAMILY) as (keyof typeof FAMILY)[]).find((k) => FAMILY[k].name === fc.name);
        if (key) seen.add(key);
      } catch {
        // skip unknown family
      }
    }
    return (["P", "N", "C", "X", "Q", "D"] as const).filter((k) => seen.has(k));
  }, [isSingle, scene.beads.types]);

  const names = scene.beads.types;
  const spots = onMark && isSingle && names?.length === beadCount ? stageSpots(scene, view, size, picked).map((s, i) => ({ ...s, wide: 9.2 * names[i].length + 12 })) : [];
  const labels = rails(spots, size.width, size.height);

  // beside the labels of a figure there is no free corner: there the buttons stand in the row below
  const controls = (
    <div
      className={cx(
        "flex gap-0.5 rounded-md",
        onMark ? "" : isFigure ? "absolute bottom-3 right-3 border border-line bg-paper p-0.5" : "absolute right-2.5 top-2.5 border border-line/80 p-0.5 bg-paper/85 backdrop-blur-sm",
      )}
    >
      <IconButton label="Closer" onClick={() => zoom(1.25)} className={isFigure ? "size-11 sm:size-9" : "size-7"}>
        <Plus className="size-3.5" />
      </IconButton>
      <IconButton label="Further away" onClick={() => zoom(1 / 1.25)} className={isFigure ? "size-11 sm:size-9" : "size-7"}>
        <Minus className="size-3.5" />
      </IconButton>
      <IconButton
        label="Turn it back"
        onClick={() => {
          userMovedRef.current = true;
          setView(defaultView);
        }}
        className={isFigure ? "size-11 sm:size-9" : "size-7"}
      >
        <RotateCcw className="size-3.5" />
      </IconButton>
    </div>
  );

  const legend = presentFamilies.map((fam) => (
    <span key={fam} className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-full" style={{ background: dark ? FAMILY[fam].fillDark : FAMILY[fam].fill }} aria-hidden="true" />
      <span className="capitalize text-ink">{FAMILY[fam].name}</span>
    </span>
  ));

  return (
    <div className={cx(compact && "flex h-full flex-col")}>
      <div
        ref={frame}
        className={cx(
          "relative w-full overflow-hidden",
          isFigure ? "min-h-[270px] flex-1 bg-paper sm:min-h-[390px] lg:min-h-[520px]" : compact && "min-h-[330px] flex-1",
        )}
        style={
          isFigure
            ? undefined
            : {
                ...(compact ? undefined : { height: size.height }),
                background: dark
                  ? "radial-gradient(circle at 50% 44%, #1a4750 0%, #0a2227 100%)"
                  : "radial-gradient(circle at 50% 44%, #fffefa 0%, #f1efe4 100%)",
              }
        }
      >
        <canvas
          key={engine}
          ref={canvasRef}
          tabIndex={0}
          role="img"
          aria-label={`${beadCount.toLocaleString("en-US")} beads${hasAtoms ? ` and the ${atomCount.toLocaleString("en-US")} atoms that were placed on them` : ""}. Drag to turn, or use the arrow keys.`}
          className={cx(compact ? "absolute inset-0" : "relative", "block cursor-grab touch-pan-y active:cursor-grabbing", FOCUS)}
          style={compact ? { width: "100%", height: "100%" } : { width: size.width, height: size.height }}
          onPointerDown={(e) => {
            userMovedRef.current = true;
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
          onDoubleClick={() => {
            userMovedRef.current = true;
            setView(defaultView);
          }}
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
        {labels.length > 0 && names && (
          <>
            <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
              {labels.map((l, i) => (
                <g key={i} opacity={marked === null || marked === i ? 1 : 0.25}>
                  <line x1={l.x} y1={l.y + (l.isAbove ? 12 : -12)} x2={spots[i].x} y2={spots[i].y} className="stroke-ink" strokeWidth={marked === i ? 1.75 : 0.9} />
                  <circle cx={spots[i].x} cy={spots[i].y} r={2.5} className="fill-ink" />
                </g>
              ))}
            </svg>
            <ul aria-label="Bead types" className="pointer-events-none absolute inset-0">
              {labels.map((l, i) => (
                <li key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: l.x, top: l.y }}>
                  <button
                    type="button"
                    aria-pressed={marked === i}
                    onClick={() => onMark?.(i)}
                    className={cx("pointer-events-auto h-11 px-0.5 text-[16px] leading-none text-ink sm:h-7", FOCUS, marked === i ? "font-bold underline decoration-2 underline-offset-4" : "font-medium hover:underline hover:underline-offset-4")}
                  >
                    {names[i]}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {!onMark && controls}

        {!isFigure && presentFamilies.length > 0 && (
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line/70 bg-paper/85 px-2.5 py-1 text-[16px] text-muted backdrop-blur-sm">{legend}</div>
        )}
      </div>

      <div
        className={cx(
          "flex flex-wrap items-center gap-x-4 gap-y-2 border-t",
          isFigure
            ? cx("border-line text-muted", onMark ? "py-1.5" : "px-4 py-2.5")
            : compact
              ? "border-line bg-side/50 px-4 py-2"
              : "border-line px-4 py-2.5",
        )}
      >
        <div className={cx("flex min-w-[180px] flex-1 items-center gap-2.5 font-medium", "text-[16px]", hasAtoms ? "text-muted" : "text-muted/60")}>
          <button
            type="button"
            disabled={!hasAtoms}
            onClick={() => mixTo(0)}
            className={cx(
              "shrink-0 rounded px-1 py-0.5 transition-colors disabled:cursor-not-allowed",
              FOCUS,
              "hover:text-ink",
              hasAtoms && mix <= 0.05 && "text-ink",
            )}
          >
            Beads
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={mix}
            disabled={!hasAtoms}
            onChange={(e) => mixTo(Number(e.target.value))}
            aria-label="From the beads to the atoms"
            className={cx("studio-range", "min-w-0 flex-1 disabled:cursor-not-allowed disabled:opacity-40")}
          />
          <button
            type="button"
            disabled={!hasAtoms}
            onClick={() => mixTo(1)}
            className={cx(
              "shrink-0 rounded px-1 py-0.5 transition-colors disabled:cursor-not-allowed",
              FOCUS,
              "hover:text-ink",
              hasAtoms && mix >= 0.95 && "text-ink",
            )}
          >
            Atoms
          </button>
        </div>

        {onMark && controls}
        {isFigure && presentFamilies.length > 0 && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[16px]">{legend}</div>}

        {!compact &&
          (alone === null ? (
            molecules.length > 1 && (
              <button type="button" onClick={() => setAlone(molecules[0])} className={cx("h-9 rounded-full border border-line px-3.5 text-[16px] text-ink hover:bg-raised", FOCUS)}>
                One molecule
              </button>
            )
          ) : (
            <div className="flex items-center gap-1 text-[16px] text-ink">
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
              <button type="button" onClick={() => setAlone(null)} className={cx("ml-1 h-9 rounded-full border border-line px-3.5 hover:bg-raised", FOCUS)}>
                All of them
              </button>
            </div>
          ))}

        {!compact && hasWater && molecules.length > 0 && alone === null && (
          <button
            type="button"
            aria-pressed={water}
            onClick={() => setWater((w) => !w)}
            className={cx("inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[16px]", FOCUS, water ? "border-ink/40 bg-raised text-ink font-medium" : "border-line text-muted hover:bg-raised hover:text-ink")}
          >
            <Droplets className="size-3.5" /> Water
          </button>
        )}
      </div>

      {!compact && (
        <p className="border-t border-line px-4 py-2 text-[16px] leading-relaxed text-muted">
          {hasAtoms ? "Drag to turn. Translucent shells match Martini 3 bead radii; atoms and bonds are rendered in CPK colours." : "Drag to turn. Each bead matches its Martini 3 radius."}
          {picked.every > 1 && ` A system this large is drawn thinned out: one molecule in ${picked.every}.`}
        </p>
      )}
    </div>
  );
}
