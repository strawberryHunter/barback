/**
 * The report Barback hands out: one page with the molecule and its beads, what every bead type is based on,
 * the numbers that were measured, and where the published model came from. The drawing is the one the page shows.
 */
import type { Analysis, MoleculeResult } from "./analyze";
import { ELEMENT, familyColour, OTHER_ELEMENT } from "./colours";
import { depict } from "./depict";
import { explainType } from "./guide";
import { Page, pdf, rgb, textWidth, type Rgb } from "./pdf";
import { beadName } from "./writers";

const INK = rgb(0.106, 0.129, 0.102);
const MUTED = rgb(0.376, 0.416, 0.369);
const LINE = rgb(0.867, 0.886, 0.855);
const ACCENT = rgb(0.337, 0.408, 0.11);

/** A colour of the page as the PDF wants it. */
function colourOf(hex: string): Rgb {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return rgb(v[0], v[1], v[2]);
}

const beadColour = (type: string) => colourOf(familyColour(type).text);
const elementColour = (el: string) => colourOf(ELEMENT[el] ?? OTHER_ELEMENT);

/** Puts the molecule with its beads into the box (x, y, w, h), PDF points. The picture is the page's own. */
function drawMolecule(page: Page, m: MoleculeResult, x: number, y: number, w: number, h: number) {
  const d = depict(m, w, { low: h / w, high: h / w, fontSize: 9 });
  // the drawing counts down the page, the PDF counts up it
  const at = ([px, py]: readonly [number, number]) => [x + px, y + h - py] as [number, number];
  const sites = new Map(m.sites.map((s) => [s.bead, s]));
  m.beads.forEach((bead, k) => {
    if (!d.shapes[k].length) return;
    page.path(
      d.shapes[k].map(([a, b]) => [at(d.atoms[a]), at(d.atoms[b])] as const),
      2 * d.reach,
      colourOf(familyColour(bead.type).fill),
      0.3,
    );
  });
  page.path(d.bonds.flat().map(([a, b]) => [at(a), at(b)] as const), Math.max(0.8, 0.11 * d.fontSize), INK);
  for (const letter of d.letters) {
    const [lx, ly] = at(letter.at);
    page.text(lx, ly - 0.35 * letter.size, letter.text, { size: letter.size, font: "Helvetica-Bold", colour: elementColour(m.chem.atoms[letter.atom].el), align: "centre" });
  }
  m.beads.forEach((bead, k) => {
    const where = d.labels[k];
    if (!where) return;
    const [lx, ly] = at(where);
    const width = textWidth(bead.type, d.fontSize, "Helvetica-Bold");
    page.box(lx - width / 2 - 1.5, ly - 0.42 * d.fontSize, width + 3, 1.15 * d.fontSize, { fill: rgb(1, 1, 1), opacity: 0.85 });
    if (sites.has(k)) page.disc(lx, ly + 0.1 * d.fontSize, 0.86 * d.fontSize, { stroke: colourOf(familyColour(bead.type).fill), width: 0.5, opacity: 0.8 });
    page.text(lx, ly - 0.35 * d.fontSize, bead.type, { size: d.fontSize, font: "Helvetica-Bold", colour: beadColour(bead.type), align: "centre" });
  });
}

const round = (x: number | null, n = 3) => (x === null ? "-" : x.toFixed(n));

/** How many ways there are to cut the molecule, short enough to read: 1430 or "1.7 x 10^6". */
export function ways(n: number): string {
  if (n < 10000) return `${Math.round(n)}`;
  const power = Math.floor(Math.log10(n));
  return `${(n / 10 ** power).toFixed(1)} x 10^${power}`;
}

/** The report as PDF bytes. A4, one page for the molecule and one for the files that were written. */
export function report(analysis: Analysis, which = 0, when = new Date()): Uint8Array {
  const m = analysis.molecules[which];
  if (!m) throw new Error(`the analysis has no molecule ${which}`);
  const W = 595.28;
  const H = 841.89;
  const left = 46;
  const right = W - 46;
  const pages: Page[] = [];
  const fresh = () => {
    const made = new Page(W, H);
    made.box(0, 0, W, H, { fill: rgb(1, 1, 1) });
    pages.push(made);
    return made;
  };
  let page = fresh();
  let y = H - 56;

  page.text(left, y, m.name, { size: 19, font: "Helvetica-Bold", colour: INK });
  page.text(right, y, "Barback", { size: 11, font: "Helvetica-Bold", colour: ACCENT, align: "right" });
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
      : `Worked out by Barback. The mapping is the most likely of ${ways(m.covers)} ways to cut this molecule into beads.`;
  page.text(left, y, origin, { size: 9, colour: INK });
  if (m.match) {
    y -= 12;
    page.text(left, y, `${m.match.cite} · doi:${m.match.doi}`, { size: 8, colour: MUTED });
  }

  // the picture: as tall as the molecule needs, never taller than a third of the page
  const width = right - left;
  const high = Math.min(250, Math.max(160, 0.46 * width));
  y -= high + 10;
  drawMolecule(page, m, left, y, width, high);
  y -= 11;
  page.text(left, y, `Each bead is the broad stroke over its atoms.${m.sites.length ? " A dashed ring marks a bead whose place follows from the beads it is joined to." : ""}`, { size: 7.5, colour: MUTED });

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

  // the beads: two lines each, so nothing has to be cut short. The charge column only when there is a charge,
  // the mapping column and the second line's evidence only when the mapping was worked out here.
  const charged = m.beads.some((b) => b.charge !== 0);
  const predicted = m.origin !== "published";
  const heads: [string, number][] = [
    ["bead", 0],
    ["type", 42],
    ["atoms", 92],
  ];
  if (predicted) heads.push(["mapping", 396]);
  if (charged) heads.push(["charge", 452]);

  const header = (first: boolean) => {
    y -= 16;
    page.text(left, y, first ? "BEADS" : "BEADS, CONTINUED", { size: 8, font: "Helvetica-Bold", colour: MUTED });
    y -= 14;
    for (const [head, at] of heads) page.text(left + at, y, head.toUpperCase(), { size: 7, colour: MUTED });
    y -= 4;
    page.line(left, y, right, y, { colour: LINE, width: 0.5 });
    y -= 12;
  };
  /** Cuts text to the room it has, and marks the cut. */
  const fit = (text: string, room: number, size: number, font: "Helvetica" | "Courier" = "Helvetica") => {
    let out = text;
    while (textWidth(out, size, font) > room && out.length > 2) out = `${out.slice(0, -2)}…`;
    return out;
  };
  header(true);
  m.beads.forEach((bead, k) => {
    if (y < 96) {
      page = fresh();
      y = H - 56;
      page.text(left, y, `${m.name} · beads`, { size: 11, font: "Helvetica-Bold", colour: INK });
      page.text(right, y, "Barback", { size: 9, font: "Helvetica-Bold", colour: ACCENT, align: "right" });
      y -= 10;
      page.line(left, y, right, y, { colour: LINE, width: 0.7 });
      header(false);
    }
    const site = m.sites.find((s) => s.bead === k);
    const names = bead.atoms.map((a) => m.atomNames[a] || `${m.chem.atoms[a].el}${a + 1}`).join(" ");
    const atoms = site ? `${names || "no atoms"} (virtual site${site.from.length ? ` of ${site.from.map((j) => beadName(m.beads[j], j, m.chem)).join(" ")}` : ""})` : names;
    page.text(left, y, beadName(bead, k, m.chem), { size: 8.5, colour: INK });
    page.text(left + 42, y, bead.type, { size: 8.5, font: "Helvetica-Bold", colour: beadColour(bead.type) });
    page.text(left + 92, y, fit(atoms, 296, 8, "Courier"), { size: 8, font: "Courier", colour: MUTED });
    if (predicted) page.text(left + 396, y, `${Math.round(100 * (m.detail[k]?.mappingProbability ?? 0))}%`, { size: 8.5, colour: MUTED });
    if (charged) page.text(left + 452, y, bead.charge > 0 ? `+${bead.charge}` : `${bead.charge}`, { size: 8.5, colour: bead.charge ? ACCENT : MUTED });

    const stands = explainType(bead.type).level.words.replace(/\.$/, "");
    const first = predicted ? m.detail[k]?.votes[0] : undefined;
    const why = !predicted
      ? ""
      : first?.evidence[0]
        ? ` · like ${first.evidence[0].name || first.evidence[0].id} (${Math.round(100 * first.evidence[0].similarity)}% alike), ${Math.round(100 * first.part)}% of the vote`
        : " · no close example among the published beads";
    page.text(left + 42, y - 9.5, fit(stands + why, right - left - 42, 7.5), { size: 7.5, colour: MUTED });
    y -= 21;
  });

  // notes
  const notes = [...analysis.file.notes, ...m.notes];
  if (notes.length) {
    if (y < 70 + 14 * Math.min(notes.length, 4)) {
      page = fresh();
      y = H - 56;
    }
    y -= 8;
    page.line(left, y, right, y, { colour: LINE, width: 0.5 });
    y -= 14;
    page.text(left, y, "WORTH KNOWING", { size: 7, font: "Helvetica-Bold", colour: MUTED });
    y -= 12;
    for (const note of notes) {
      if (y < 70) {
        page = fresh();
        y = H - 56;
      }
      page.text(left, y, `· ${fit(note, right - left - 8, 7.5)}`, { size: 7.5, colour: MUTED });
      y -= 10;
    }
  }

  // the foot, on every page
  const source = (analysis.file.name || "structure").split(/[\\/]/).pop();
  pages.forEach((sheet, i) => {
    sheet.line(left, 56, right, 56, { colour: LINE, width: 0.5 });
    sheet.text(left, 44, `${source} · read as ${analysis.file.format.toUpperCase()} · everything was worked out in the browser`, { size: 7.5, colour: MUTED });
    sheet.text(right, 44, pages.length > 1 ? `barback · ${i + 1} of ${pages.length}` : "barback", { size: 7.5, colour: MUTED, align: "right" });
  });
  return pdf(pages, { title: `${m.name}: Martini 3 model`, subject: "Martini 3 mapping and bead types by Barback" });
}
