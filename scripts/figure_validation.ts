/**
 * Draws the validation figure of the paper with Barback's own PDF writer.
 * Usage: vite-node scripts/figure_validation.ts -- out.pdf
 *
 * (a) how often the method finds the published mapping and bead types, in three tests
 * (b) the surface of 154 structures against gmx sasa
 * (c) the free-energy sum against the simulated values it was fitted on
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Page, pdf, rgb, textWidth } from "../src/lib/pdf";

const out = process.argv[2];
if (!out) throw new Error("give a file to write the figure to");

const INK = rgb(0.07, 0.08, 0.11);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.82, 0.84, 0.88);
const ACCENT = rgb(0.357, 0.298, 1);
const WARM = rgb(0.96, 0.45, 0.19);
const GREEN = rgb(0, 0.66, 0.54);

const read = (name: string) => JSON.parse(readFileSync(`validation/${name}.json`, "utf8")) as Record<string, never>;
const random = read("benchmark-random") as unknown as { summary: Record<string, number> };
const similar = read("benchmark-similar") as unknown as { summary: Record<string, number> };
const external = read("benchmark-external") as unknown as { summary: Record<string, number> };
const sasa = read("sasa") as unknown as { rows: { molecule: string; kind: string; points: number; barback: number; gmx: number }[] };
const logp = read("logp") as unknown as { loo: { rmse: number; r2: number }; fittedAgainstSimulated: { dGsimulated: number; dGfitted: number }[] };

const W = 510;
const H = 190;
const page = new Page(W, H);
page.box(0, 0, W, H, { fill: rgb(1, 1, 1) });

const panel = (x: number, letter: string, title: string) => {
  page.text(x, H - 16, letter, { size: 9, font: "Helvetica-Bold", colour: INK });
  page.text(x + 11, H - 16, title, { size: 7.6, colour: MUTED });
};

const keyOf = (s: Record<string, number>, part: string) => {
  const key = Object.keys(s).find((k) => k.includes(part));
  if (!key) throw new Error(`no number called "${part}" in the benchmark; it has ${Object.keys(s).join(", ")}`);
  return s[key];
};

// (a) three tests, three numbers each
panel(16, "a", "found again, % of beads");
const tests: [string, Record<string, number>][] = [
  ["random\nfolds", random.summary],
  ["similar\nleft out", similar.summary],
  ["another\nlibrary", external.summary],
];
const bars: [string, string, ReturnType<typeof rgb>][] = [
  ["beads found", "published beads found", ACCENT],
  ["type", "same type for the published atoms", GREEN],
  ["+/-1 level", "at most one level apart", WARM],
];
const left = 26;
const bottom = 40;
const high = 104;
for (let t = 0; t <= 100; t += 25) {
  const y = bottom + (high * t) / 100;
  page.line(left, y, left + 128, y, { colour: LINE, width: 0.4 });
  page.text(left - 4, y - 2, `${t}`, { size: 6, colour: MUTED, align: "right" });
}
tests.forEach(([name, summary], i) => {
  const x0 = left + 6 + i * 43;
  bars.forEach(([, key, colour], j) => {
    const value = keyOf(summary, key);
    page.box(x0 + j * 11, bottom, 9, (high * value) / 100, { fill: colour, opacity: 0.85 });
    page.text(x0 + j * 11 + 4.5, bottom + (high * value) / 100 + 3, `${Math.round(value)}`, { size: 5.6, colour: MUTED, align: "centre" });
  });
  name.split("\n").forEach((line, k) => page.text(x0 + 16, bottom - 9 - k * 7, line, { size: 6.4, colour: MUTED, align: "centre" }));
});
// the swatches are laid out by the width of the words, so a longer label cannot run into the next one
let keyAt = left + 8;
for (const [label, , colour] of bars) {
  page.box(keyAt, 12, 6, 6, { fill: colour, opacity: 0.85 });
  page.text(keyAt + 9, 12.5, label, { size: 6.2, colour: MUTED });
  keyAt += 9 + textWidth(label, 6.2) + 8;
}

// (b) the surface against gmx sasa
panel(186, "b", "surface, nm² (90 atomistic, 64 CG)");
const fine = sasa.rows.filter((r) => r.points === 4800);
if (!fine.length) throw new Error("the surface file holds no rows measured with 4800 points");
const top = Math.ceil(Math.max(...fine.flatMap((r) => [r.barback, r.gmx])));
const bx = 206;
const by = 40;
const size = 104;
page.box(bx, by, size, size, { stroke: LINE, width: 0.5 });
page.line(bx, by, bx + size, by + size, { colour: LINE, width: 0.6 });
for (const row of fine) page.disc(bx + (size * row.gmx) / top, by + (size * row.barback) / top, 1.6, { fill: row.kind === "cg" ? ACCENT : WARM, opacity: 0.5 });
page.text(bx + size / 2, by - 11, `gmx sasa, nm²`, { size: 6.4, colour: MUTED, align: "centre" });
page.text(bx - 4, by + size / 2, "Barback", { size: 6.4, colour: MUTED, align: "right" });
page.text(bx - 4, by - 2, "0", { size: 6, colour: MUTED, align: "right" });
page.text(bx - 4, by + size - 2, `${top}`, { size: 6, colour: MUTED, align: "right" });
page.text(bx + size, by + size + 4, "median difference 0.12 % (atoms), 0.08 % (beads)", { size: 6, colour: MUTED, align: "right" });
[["atoms", WARM], ["beads", ACCENT]].forEach(([label, colour], i) => {
  page.disc(bx + 6 + i * 34, by + 10, 2, { fill: colour as ReturnType<typeof rgb>, opacity: 0.6 });
  page.text(bx + 11 + i * 34, by + 8, label as string, { size: 6, colour: MUTED });
});

// (c) the free-energy sum against the simulated values
panel(356, "c", "transfer free energy, kJ/mol");
const points = logp.fittedAgainstSimulated;
const lo = Math.floor(Math.min(...points.flatMap((p) => [p.dGsimulated, p.dGfitted])) / 10) * 10;
const hi = Math.ceil(Math.max(...points.flatMap((p) => [p.dGsimulated, p.dGfitted])) / 10) * 10;
const cx = 376;
const cy = 40;
const at = (v: number) => (size * (v - lo)) / (hi - lo);
page.box(cx, cy, size, size, { stroke: LINE, width: 0.5 });
page.line(cx + at(lo), cy + at(lo), cx + at(hi), cy + at(hi), { colour: LINE, width: 0.6 });
for (const p of points) page.disc(cx + at(p.dGsimulated), cy + at(p.dGfitted), 1.6, { fill: GREEN, opacity: 0.5 });
page.text(cx + size / 2, cy - 11, "simulated (published)", { size: 6.4, colour: MUTED, align: "centre" });
page.text(cx - 4, cy + size / 2, "sum over beads", { size: 6.4, colour: MUTED, align: "right" });
page.text(cx - 4, cy - 2, `${lo}`, { size: 6, colour: MUTED, align: "right" });
page.text(cx - 4, cy + size - 2, `${hi}`, { size: 6, colour: MUTED, align: "right" });
const note = `${points.length} molecules, leaving one out: ${logp.loo.rmse.toFixed(1)} kJ/mol, R² ${logp.loo.r2.toFixed(2)}`;
page.text(cx + size, cy + size + 4, note, { size: 6, colour: MUTED, align: "right" });

writeFileSync(out, pdf([page], { title: "Barback validation" }));
console.log(`wrote ${out}: ${fine.length} surface points, ${points.length} free energies`);
