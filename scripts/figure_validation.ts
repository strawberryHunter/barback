/**
 * Draws the validation figure of the paper with Barback's own PDF writer.
 * Usage: vite-node scripts/figure_validation.ts -- out.pdf
 *
 * (a) how often the published mapping, beads and bead types are found, in three tests
 * (b) the same against Auto-MartiniM3, on molecules of a library that Barback never saw
 * (c) hands and planar torsions after beads are turned back into atoms, against Backward
 * (d) how far the heavy atoms end from the right ones, molecule by molecule, against Backward
 * (e) the surface of 154 structures against gmx sasa
 * (f) the free-energy sum against the simulated values it was fitted on
 * Every number is read from validation/.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Page, pdf, rgb, textWidth, type Rgb } from "../src/lib/pdf";

const out = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!out) throw new Error("give a file to write the figure to");

const INK = rgb(0.07, 0.11, 0.16);
const MUTED = rgb(0.3, 0.35, 0.42);
const LINE = rgb(0.82, 0.84, 0.88);
const OURS = rgb(20 / 255, 86 / 255, 158 / 255);
const MIDDLE = rgb(0.43, 0.6, 0.79);
const LIGHT = rgb(0.74, 0.82, 0.91);
const OTHER = rgb(194 / 255, 87 / 255, 26 / 255);

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../validation/${name}.json`, import.meta.url), "utf8")) as T;
type Summary = Record<string, number>;
const [random, similar, external] = ["random", "similar", "external"].map((k) => read<{ summary: Summary }>(`benchmark-${k}`).summary);
const unseen = read<{ unseen: Record<string, { molecules: number } & Record<string, Summary | Record<string, Record<string, [number, number]>>>> }>("automartini").unseen["where Auto-MartiniM3 gave a model"];
interface Tally { name: string; off: { mean: number }; hands: { count: number; wrong: number }; doubles: { count: number; wrong: number } }
const backward = read<{ molecules: Tally[]; barback: Tally[] }>("backward");
const sasa = read<{ rows: { kind: string; points: number; barback: number; gmx: number }[] }>("sasa");
const logp = read<{ loo: { rmse: number; r2: number }; fittedAgainstSimulated: { dGsimulated: number; dGfitted: number }[] }>("logp");

const need = (s: Summary, key: string) => {
  if (!Number.isFinite(s[key])) throw new Error(`no number called "${key}"; there are ${Object.keys(s).join(", ")}`);
  return s[key];
};

const W = 510;
const H = 384;
const page = new Page(W, H);
page.box(0, 0, W, H, { fill: rgb(1, 1, 1) });
const say = (x: number, y: number, text: string, more: { size?: number; align?: "left" | "centre" | "right"; colour?: Rgb } = {}) => page.text(x, y, text, { size: 7, colour: MUTED, ...more });
const TOP = 218; // foot of the upper row of plots
const LOW = 34; // foot of the lower row
const HIGH = 112;
const LEFT = [30, 204, 376];
const WIDE = 122;

const panel = (x: number, foot: number, letter: string, title: string) => {
  page.text(x - 22, foot + HIGH + 30, letter, { size: 10, font: "Helvetica-Bold", colour: INK });
  page.text(x - 10, foot + HIGH + 30, title, { size: 7.6, colour: INK });
};
/** Swatches with their names in a row; each starts where the last name ends. */
const names = (x: number, y: number, of: readonly (readonly [string, Rgb])[]) => {
  let at = x;
  for (const [name, colour] of of) {
    page.box(at, y, 6, 6, { fill: colour });
    say(at + 8.5, y + 0.6, name);
    at += 8.5 + textWidth(name, 7) + 9;
  }
};
const percent = (x: number, foot: number, wide: number) => {
  for (let t = 0; t <= 100; t += 25) {
    const y = foot + (HIGH * t) / 100;
    page.line(x, y, x + wide, y, { colour: LINE, width: 0.4 });
    say(x - 4, y - 2.4, `${t}`, { align: "right" });
  }
};
const bar = (x: number, foot: number, wide: number, value: number, colour: Rgb, range?: readonly [number, number]) => {
  page.box(x, foot, wide, (HIGH * value) / 100, { fill: colour });
  if (range) page.line(x + wide / 2, foot + (HIGH * range[0]) / 100, x + wide / 2, foot + (HIGH * range[1]) / 100, { colour: INK, width: 0.8 });
  say(x + wide / 2, foot + (HIGH * (range ? range[1] : value)) / 100 + 2.5, value.toFixed(0), { align: "centre", size: 6.6 });
};

// (a)
panel(LEFT[0], TOP, "a", "Published models found again, %");
percent(LEFT[0], TOP, WIDE);
const measures: [string, string, Rgb][] = [["mapping", "same mapping, % of molecules", OURS], ["beads", "published beads found, %", MIDDLE], ["types", "same type for the published atoms, %", LIGHT]];
([["random", "folds", random], ["similar", "left out", similar], ["another", "library", external]] as const).forEach(([one, two, s], i) => {
  const x = LEFT[0] + 4 + i * 41;
  measures.forEach(([, key, colour], j) => bar(x + j * 11.5, TOP, 10, need(s, key), colour));
  say(x + 16.5, TOP - 9, one, { align: "centre" });
  say(x + 16.5, TOP - 17, two, { align: "centre" });
});
names(LEFT[0] + 2, TOP + HIGH + 14, measures.map(([name, , colour]) => [name, colour] as const));

// (b)
panel(LEFT[1], TOP, "b", `Against Auto-MartiniM3, % (${unseen.molecules} molecules)`);
percent(LEFT[1], TOP, WIDE);
const ranges = unseen["95 % intervals"] as Record<string, Record<string, [number, number]>>;
([["same", "mapping", "same mapping, % of molecules"], ["same atoms", "and type", "atoms and type both right, % of beads"]] as const).forEach(([one, two, key], i) => {
  const x = LEFT[1] + 9 + i * 60;
  bar(x, TOP, 21, need(unseen["Barback, data set in none of its models"] as Summary, key), OURS, ranges.Barback[key]);
  bar(x + 23, TOP, 21, need(unseen["Auto-MartiniM3"] as Summary, key), OTHER, ranges["Auto-MartiniM3"][key]);
  say(x + 22, TOP - 9, one, { align: "centre" });
  say(x + 22, TOP - 17, two, { align: "centre" });
});
names(LEFT[1] + 2, TOP + HIGH + 14, [["Barback", OURS], ["Auto-MartiniM3", OTHER]]);

// (c)
panel(LEFT[2], TOP, "c", "Beads to atoms: geometry kept, %");
percent(LEFT[2], TOP, WIDE);
const kept = (of: Tally[], what: "hands" | "doubles") => {
  const [count, wrong] = [of.reduce((t, r) => t + r[what].count, 0), of.reduce((t, r) => t + r[what].wrong, 0)];
  return (100 * (count - wrong)) / count;
};
([["stereo-", "centres", "hands"], ["planar", "torsions", "doubles"]] as const).forEach(([one, two, what], i) => {
  const x = LEFT[2] + 9 + i * 60;
  bar(x, TOP, 21, kept(backward.barback, what), OURS);
  bar(x + 23, TOP, 21, kept(backward.molecules, what), OTHER);
  say(x + 22, TOP - 9, one, { align: "centre" });
  say(x + 22, TOP - 17, two, { align: "centre" });
});
names(LEFT[2] + 2, TOP + HIGH + 14, [["Barback", OURS], ["Backward", OTHER]]);

// (d)
panel(LEFT[0], LOW, "d", "Beads to atoms: RMSD, nm");
const short: Record<string, string> = { polyhydroxybutyrate6: "PHB, 6 units", polypropylene24: "PP, 24 units", polystyrene8: "PS, 8 units" };
const from = LEFT[0] + 30;
const along = (nm: number) => from + ((WIDE - 30) * nm) / 0.15;
for (const t of [0, 0.05, 0.1, 0.15]) {
  page.line(along(t), LOW, along(t), LOW + HIGH, { colour: LINE, width: 0.4 });
  say(along(t), LOW - 9, `${t}`, { align: "centre" });
}
backward.barback.forEach((r, i) => {
  const other = backward.molecules.find((m) => m.name === r.name);
  if (!other) throw new Error(`${r.name} was not done with Backward`);
  const y = LOW + HIGH - 8 - i * 13.6;
  say(from - 4, y - 2.4, short[r.name] ?? r.name, { align: "right", size: 6.6 });
  page.line(along(r.off.mean), y, along(other.off.mean), y, { colour: LINE, width: 1.4 });
  page.disc(along(other.off.mean), y, 2.6, { fill: OTHER });
  page.disc(along(r.off.mean), y, 2.6, { fill: OURS });
});
names(from, LOW + HIGH + 14, [["Barback", OURS], ["Backward", OTHER]]);

/** A square plot of two things that should be equal. */
const square = (x: number, low: number, high: number, points: readonly (readonly [number, number, Rgb])[], across: string) => {
  const at = (v: number) => (HIGH * (v - low)) / (high - low);
  page.box(x, LOW, HIGH, HIGH, { stroke: LINE, width: 0.5 });
  page.line(x, LOW, x + HIGH, LOW + HIGH, { colour: LINE, width: 0.6 });
  for (const [a, b, colour] of points) page.disc(x + at(a), LOW + at(b), 1.7, { fill: colour, opacity: 0.55 });
  for (const v of [low, high]) {
    say(x - 4, LOW + at(v) - 2.4, `${v}`, { align: "right" });
    say(x + at(v), LOW - 9, `${v}`, { align: "centre" });
  }
  say(x + HIGH / 2, LOW - 18, across, { align: "centre" });
};

// (e)
const fine = sasa.rows.filter((r) => r.points === 4800);
if (!fine.length) throw new Error("the surface file holds no rows measured with 4800 points");
panel(LEFT[1], LOW, "e", "Accessible surface from Barback, nm²");
square(LEFT[1], 0, Math.ceil(Math.max(...fine.flatMap((r) => [r.barback, r.gmx]))), fine.map((r) => [r.gmx, r.barback, r.kind === "cg" ? OURS : OTHER] as const), "gmx sasa, nm²");
const many = (kind: string) => fine.filter((r) => r.kind === kind).length;
names(LEFT[1] + 2, LOW + HIGH + 14, [[`${many("aa")} atomistic`, OTHER], [`${many("cg")} bead models`, OURS]]);

// (f)
const points = logp.fittedAgainstSimulated;
const ends = points.flatMap((p) => [p.dGsimulated, p.dGfitted]);
panel(LEFT[2], LOW, "f", "Transfer energy from bead types, kJ/mol");
square(LEFT[2], Math.floor(Math.min(...ends) / 10) * 10, Math.ceil(Math.max(...ends) / 10) * 10, points.map((p) => [p.dGsimulated, p.dGfitted, OURS] as const), "simulated (published), kJ/mol");
say(LEFT[2] + 2, LOW + HIGH + 14.6, `${points.length} molecules, leave-one-out error ${logp.loo.rmse.toFixed(1)}`);

writeFileSync(out, pdf([page], { title: "Barback validation" }));
console.log(`wrote ${out}: ${fine.length} surface points, ${points.length} free energies, ${backward.barback.length} molecules turned back`);
