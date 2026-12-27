/**
 * The report BeadLens hands out: one page with the molecule and its beads, what every bead type is based on,
 * the numbers that were measured, and where the published model came from.
 */
import type { Analysis, MoleculeResult } from "./analyze";
import { closest, fit, project, springLayout } from "./layout";
import { Page, pdf, rgb, textWidth, type Rgb } from "./pdf";
import { splitType } from "./typing";
import { beadName } from "./writers";

const INK = rgb(0.07, 0.08, 0.11);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.87, 0.9);
const ACCENT = rgb(0.357, 0.298, 1);

/** A colour for each family of bead types; the same hues as on the page. */
const FAMILY: Record<string, Rgb> = {
  P: rgb(0.15, 0.49, 0.88),
  N: rgb(0, 0.66, 0.54),
  C: rgb(0.96, 0.45, 0.19),
  X: rgb(0.42, 0.3, 0.89),
  Q: rgb(0.93, 0.28, 0.18),
  D: rgb(0.93, 0.5, 0.68),
};

const familyColour = (type: string) => FAMILY[splitType(type).family] ?? MUTED;

const ELEMENT: Record<string, Rgb> = { N: rgb(0.18, 0.44, 0.82), O: rgb(0.82, 0.25, 0.18), S: rgb(0.79, 0.64, 0.15), P: rgb(0.83, 0.46, 0.12), F: rgb(0.16, 0.64, 0.42), Cl: rgb(0.21, 0.63, 0.35), Br: rgb(0.6, 0.36, 0.18), I: rgb(0.48, 0.28, 0.71) };

/** Puts the molecule with its beads into the box (x, y, w, h), PDF points. */
function drawMolecule(page: Page, m: MoleculeResult, x: number, y: number, w: number, h: number) {
  const flat = m.xyz.length === m.chem.atoms.length ? project(m.xyz) : springLayout(m.chem);
  const points = fit(flat, w, h, 26).map(([px, py]) => [x + px, y + h - py] as [number, number]);
  const r = Math.max(3, Math.min(9, closest(points) / 2.4));
  m.beads.forEach((bead) => {
    if (!bead.atoms.length) return;
    const colour = familyColour(bead.type);
    for (const a of bead.atoms) page.disc(points[a][0], points[a][1], r * (bead.shared.includes(a) ? 1.5 : 1.95), { fill: colour, opacity: bead.shared.includes(a) ? 0.15 : 0.25 });
    const inside = m.chem.bonds.filter(([a, b]) => bead.atoms.includes(a) && bead.atoms.includes(b));
    const pairs = inside.length ? inside : bead.atoms.flatMap((a, i) => bead.atoms.slice(i + 1).map((b) => [a, b] as [number, number]));
    for (const [a, b] of pairs) page.stroke(points[a][0], points[a][1], points[b][0], points[b][1], r * 3.2, colour, 0.2);
  });
  m.chem.bonds.forEach(([i, j], k) => {
    page.line(points[i][0], points[i][1], points[j][0], points[j][1], { width: m.chem.order[k] > 1 ? 2.2 : 1.3, colour: rgb(0.3, 0.32, 0.36), opacity: 0.85 });
  });
  m.chem.atoms.forEach((atom, i) => {
    page.disc(points[i][0], points[i][1], r, { fill: rgb(1, 1, 1), stroke: ELEMENT[atom.el] ?? MUTED, width: 1 });
    if (atom.el !== "C") page.text(points[i][0], points[i][1] - Math.max(6.5, r * 1.3) * 0.35, atom.el, { size: Math.max(6.5, r * 1.3), colour: ELEMENT[atom.el] ?? INK, align: "centre", font: "Helvetica-Bold" });
  });
  m.beads.forEach((bead) => {
    const list = bead.atoms.length ? bead.atoms : (bead.centreOf ?? []).flatMap((i) => m.beads[i].atoms);
    if (!list.length) return;
    const cx = list.reduce((t, a) => t + points[a][0], 0) / list.length;
    const cy = list.reduce((t, a) => t + points[a][1], 0) / list.length;
    const width = textWidth(bead.type, 8, "Helvetica-Bold");
    page.box(cx - width / 2 - 1.5, cy - 3, width + 3, 10, { fill: rgb(1, 1, 1), opacity: 0.8 });
    page.text(cx, cy, bead.type, { size: 8, font: "Helvetica-Bold", colour: familyColour(bead.type), align: "centre" });
  });
}

const round = (x: number | null, n = 3) => (x === null ? "-" : x.toFixed(n));

/** How many ways there are to cut the molecule, short enough to read: 1430 or "1.7 x 10^6". */
export function ways(n: number): string {
  if (n < 10000) return `${Math.round(n)}`;
  const power = Math.floor(Math.log10(n));
  return `${(n / 10 ** power).toFixed(1)} x 10^${power}`;
}

/** Width over height of the molecule as it will be drawn, so the picture gets the room it needs and no more. */
function aspect(m: MoleculeResult): number {
  const flat = m.xyz.length === m.chem.atoms.length ? project(m.xyz) : springLayout(m.chem);
  const xs = flat.map((p) => p[0]);
  const ys = flat.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  return h > 1e-6 && w > 1e-6 ? w / h : 1;
}

/** The report as PDF bytes. A4, one page for the molecule and one for the files that were written. */
export function report(analysis: Analysis, which = 0, when = new Date()): Uint8Array {
  const m = analysis.molecules[which];
  if (!m) throw new Error(`the analysis has no molecule ${which}`);
  const W = 595.28;
  const H = 841.89;
  const left = 46;
  const right = W - 46;
  const page = new Page(W, H);
  page.box(0, 0, W, H, { fill: rgb(1, 1, 1) });
  let y = H - 56;

  page.text(left, y, m.name, { size: 19, font: "Helvetica-Bold", colour: INK });
  page.text(right, y, "BeadLens", { size: 11, font: "Helvetica-Bold", colour: ACCENT, align: "right" });
  y -= 15;
  page.text(left, y, `${m.formula} · ${m.chem.atoms.length} heavy atoms · ${m.beads.length} Martini 3 beads`, { size: 9.5, colour: MUTED });
  page.text(right, y, `${when.toISOString().slice(0, 10)} · Martini 3`, { size: 8.5, colour: MUTED, align: "right" });
  y -= 10;
  page.line(left, y, right, y, { colour: LINE, width: 0.7 });

  // where the model comes from
  y -= 18;
  const origin =
    m.origin === "published"
      ? `Published model: ${m.match?.id}. Mapping and bead types are those of the published topology, not worked out here.`
      : `Worked out by BeadLens. The mapping is the most likely of ${ways(m.covers)} ways to cut this molecule into beads.`;
  page.text(left, y, origin, { size: 9, colour: INK });
  if (m.match) {
    y -= 12;
    page.text(left, y, `${m.match.cite} · doi:${m.match.doi}`, { size: 8, colour: MUTED });
  }

  // the picture: as tall as the molecule needs, never taller than a third of the page
  const width = right - left;
  const high = Math.min(260, Math.max(150, width / aspect(m)));
  y -= high + 10;
  drawMolecule(page, m, left, y, width, high);
  y -= 11;
  page.text(left, y, "Atoms of one bead share a halo; a paler halo marks an atom that two beads share.", { size: 7.5, colour: MUTED });

  // the numbers
  y -= 22;
  const stats: [string, string][] = [
    ["surface, atoms", `${round(m.sasaAA, 2)} nm²`],
    ["surface, beads", `${round(m.sasaCG, 2)} nm²`],
    ["Rg, atoms", `${round(m.rgAA)} nm`],
    ["Rg, beads", `${round(m.rgCG)} nm`],
  ];
  const cell = (right - left) / stats.length;
  stats.forEach(([label, value], i) => {
    page.text(left + i * cell, y, label.toUpperCase(), { size: 7, colour: MUTED });
    page.text(left + i * cell, y - 12, value, { size: 11, font: "Helvetica-Bold", colour: INK });
  });
  y -= 20;
  page.text(left, y - 10, "Surfaces use a 0.191 nm probe, the radius of Martini water; Rg is mass weighted for the atoms.", { size: 7.5, colour: MUTED });

  // oil against water
  y -= 32;
  page.line(left, y, right, y, { colour: LINE, width: 0.5 });
  y -= 14;
  page.text(left, y, "OIL AGAINST WATER", { size: 7, font: "Helvetica-Bold", colour: MUTED });
  y -= 14;
  const p = m.logP;
  const oil: [string, string][] = [];
  if (p.published !== null) oil.push(["simulated, published model", `${p.published >= 0 ? "+" : ""}${p.published.toFixed(2)} log P`]);
  if (p.measured !== null) oil.push(["measured in a lab", `${p.measured >= 0 ? "+" : ""}${p.measured.toFixed(2)} log P`]);
  oil.push(["from the bead types", p.trusted ? `${p.value >= 0 ? "+" : ""}${p.value.toFixed(2)} ± ${p.sd.toFixed(2)} log P` : "not given"]);
  const slot = (right - left) / Math.max(3, oil.length);
  oil.forEach(([label, value], i) => {
    page.text(left + i * slot, y, label.toUpperCase(), { size: 7, colour: MUTED });
    page.text(left + i * slot, y - 12, value, { size: 11, font: "Helvetica-Bold", colour: INK });
  });
  y -= 22;
  page.text(
    left,
    y - 10,
    p.trusted
      ? "The sum over beads was fitted on 178 published metabolite models; it reproduces their simulated free energies to 0.64 log P."
      : `No number from the bead types: the fit covers ${p.covers.min.toFixed(1)} to ${p.covers.max.toFixed(1)} log P and this molecule falls outside it. Run a free-energy calculation.`,
    { size: 7.5, colour: MUTED },
  );
  y -= 24;
  page.line(left, y, right, y, { colour: LINE, width: 0.7 });

  // the beads: the charge column only when there is a charge, the chance column only when the mapping was worked out here
  y -= 16;
  page.text(left, y, "BEADS", { size: 8, font: "Helvetica-Bold", colour: MUTED });
  y -= 14;
  const charged = m.beads.some((b) => b.charge !== 0);
  const predicted = m.origin !== "published";
  const table: { head: string; at: number; get: (bead: MoleculeResult["beads"][number], k: number) => string; colour?: (bead: MoleculeResult["beads"][number]) => Rgb; font?: "Helvetica" | "Helvetica-Bold" | "Courier"; size?: number }[] = [
    { head: "bead", at: 0, get: (bead, k) => beadName(bead, k, m.chem) },
    { head: "type", at: 44, get: (bead) => bead.type, colour: (bead) => familyColour(bead.type), font: "Helvetica-Bold" },
    { head: "atoms", at: 88, get: (bead) => (bead.atoms.length ? bead.atoms.map((a) => m.atomNames[a] || `${m.chem.atoms[a].el}${a + 1}`).join(" ") : "ring centre, no atoms"), font: "Courier", size: 8 },
  ];
  let at = 262;
  if (predicted) {
    table.push({ head: "mapping", at, get: (_bead, k) => `${Math.round(100 * (m.detail[k]?.mappingProbability ?? 0))}%` });
    at += 46;
  }
  if (charged) {
    table.push({ head: "charge", at, get: (bead) => (bead.charge > 0 ? `+${bead.charge}` : `${bead.charge}`), colour: (bead) => (bead.charge ? ACCENT : MUTED) });
    at += 42;
  }
  if (predicted)
    table.push({
      head: "why this type",
      at,
      get: (_bead, k) => {
        const first = m.detail[k]?.votes[0];
        if (!first?.evidence[0]) return "no close example";
        return `like ${first.evidence[0].name || first.evidence[0].id} (${Math.round(100 * first.evidence[0].similarity)}%), ${Math.round(100 * first.part)}% of the vote`;
      },
    });
  for (const column of table) page.text(left + column.at, y, column.head.toUpperCase(), { size: 7, colour: MUTED });
  y -= 4;
  page.line(left, y, right, y, { colour: LINE, width: 0.5 });
  y -= 12;
  m.beads.forEach((bead, k) => {
    if (y < 90) return;
    for (const [i, column] of table.entries()) {
      const room = (i + 1 < table.length ? table[i + 1].at : right - left) - column.at - 6;
      const size = column.size ?? 8.5;
      let text = column.get(bead, k);
      while (textWidth(text, size, column.font ?? "Helvetica") > room && text.length > 2) text = `${text.slice(0, -2)}\u2026`;
      page.text(left + column.at, y, text, { size, font: column.font, colour: column.colour?.(bead) ?? (i < 2 ? INK : MUTED) });
    }
    y -= 12;
  });

  // notes and the foot
  const notes = [...analysis.file.notes, ...m.notes];
  if (notes.length && y > 110) {
    y -= 8;
    page.line(left, y, right, y, { colour: LINE, width: 0.5 });
    y -= 14;
    page.text(left, y, "WORTH KNOWING", { size: 7, font: "Helvetica-Bold", colour: MUTED });
    y -= 12;
    for (const note of notes) {
      if (y < 70) break;
      const text = note.length > 110 ? `${note.slice(0, 108)}…` : note;
      page.text(left, y, `· ${text}`, { size: 7.5, colour: MUTED });
      y -= 10;
    }
  }
  page.line(left, 56, right, 56, { colour: LINE, width: 0.5 });
  const source = (analysis.file.name || "structure").split(/[\\/]/).pop();
  page.text(left, 44, `${source} · read as ${analysis.file.format.toUpperCase()} · everything was worked out in the browser`, { size: 7.5, colour: MUTED });
  page.text(right, 44, "beadlens", { size: 7.5, colour: MUTED, align: "right" });
  return pdf([page], { title: `${m.name}: Martini 3 model`, subject: "Martini 3 mapping and bead types by BeadLens" });
}
