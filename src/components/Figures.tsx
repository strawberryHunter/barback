/**
 * The plots of the pages: every point comes from src/data/figures.json, which scripts/figures.ts writes from the files
 * in validation/, or is handed in from src/data/provenance.json. Axes carry their units, letters are drawn at their real size, and Barback is always the filled
 * circle, the other program the open square, so that the two can be told apart without colour.
 */
import { useState, type PointerEvent, type ReactNode } from "react";
import type { Estimate, Figures } from "../../scripts/figures";
import points from "../data/figures.json";
import { useWidth } from "./Structure";
import { cx, FOCUS } from "./ui";

export const DATA = points as unknown as Figures;
const REPOSITORY = "https://github.com/strawberryHunter/barback/blob/main/";

/** Maps a value between `from` and `to` onto the screen between `a` and `b`. */
export const scale = (from: number, to: number, a: number, b: number) => (v: number) => a + ((v - from) / (to - from)) * (b - a);

/** The name of a test molecule as it is read: a number at the end counts the units of a polymer. */
export function moleculeName(name: string): string {
  const [, word, units] = /^([a-z]+?)(\d*)$/i.exec(name) ?? [null, name, ""];
  const capital = word.charAt(0).toUpperCase() + word.slice(1);
  return units ? `${capital} ${units}-mer` : capital;
}

/** Root mean square of the differences of pairs. */
export function rmse(pairs: readonly (readonly [number, number])[]): number {
  if (!pairs.length) throw new Error("no pairs to compare");
  return Math.sqrt(pairs.reduce((t, [a, b]) => t + (a - b) ** 2, 0) / pairs.length);
}

/** Median and largest difference of pairs, in % of the first of each. */
export function percentOff(pairs: readonly (readonly [number, number])[]): { median: number; most: number } {
  if (!pairs.length) throw new Error("no pairs to compare");
  const off = pairs.map(([a, b]) => (100 * Math.abs(b - a)) / a).sort((x, y) => x - y);
  const half = off.length >> 1;
  return { median: off.length % 2 ? off[half] : (off[half - 1] + off[half]) / 2, most: off[off.length - 1] };
}

/** A figure or a table with its number, what it shows in words, and the file its numbers are in. */
export function Numbered({ label, data, children, caption, className }: { label: string; data?: string; children: ReactNode; caption: ReactNode; className?: string }) {
  const table = label.startsWith("Table");
  const words = (
    <figcaption className={cx("max-w-[72ch] font-['STIX_Two_Text'] text-[18px] leading-[1.42] text-ink", table ? "mb-3" : "mt-3")}>
      <b className="font-semibold text-ink">{label}.</b> {caption}
      {data && (
        <>
          {" "}
          <a href={`${REPOSITORY}${data}`} target="_blank" rel="noreferrer" className={cx("whitespace-nowrap text-accent underline decoration-1 underline-offset-2", FOCUS)}>
            Data
          </a>
        </>
      )}
    </figcaption>
  );
  return (
    <figure className={cx("min-w-0", className)}>
      {table && words}
      {children}
      {!table && words}
    </figure>
  );
}

type Who = "ours" | "theirs";

function Mark({ who, x, y, r = 5.5, children }: { who: Who; x: number; y: number; r?: number; children?: ReactNode }) {
  return who === "ours" ? (
    <circle cx={x} cy={y} r={r} className="fill-mark stroke-paper" strokeWidth={1}>
      {children}
    </circle>
  ) : (
    <rect x={x - r + 0.75} y={y - r + 0.75} width={2 * r - 1.5} height={2 * r - 1.5} className="fill-paper stroke-other" strokeWidth={2}>
      {children}
    </rect>
  );
}

function Legend({ names }: { names: [string, string] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-[16px] text-ink">
      {names.map((name, k) => (
        <li key={name} className="inline-flex items-center gap-2">
          <svg width={14} height={14} aria-hidden="true">
            <Mark who={k === 0 ? "ours" : "theirs"} x={7} y={7} />
          </svg>
          {name}
        </li>
      ))}
    </ul>
  );
}

const TEXT = "fill-ink text-[16px]";
const QUIET = "fill-muted text-[16px]";

/** An axis along the bottom with its ticks, their numbers and what it measures. */
function Across({ ticks, at, y, from, to, label, form = String }: { ticks: readonly number[]; at: (v: number) => number; y: number; from: number; to: number; label: string; form?: (v: number) => string }) {
  // where the numbers would touch each other only every second or third one is written, always with the first
  const widest = Math.max(...ticks.map((t) => form(t).length)) * 9 + 8;
  const every = Math.max(1, Math.ceil(widest / Math.abs(at(ticks[1]) - at(ticks[0]))));
  return (
    <g>
      <line x1={from} x2={to} y1={y} y2={y} className="stroke-ink" />
      {ticks.map((t, k) => (
        <g key={t}>
          <line x1={at(t)} x2={at(t)} y1={y} y2={y + 5} className="stroke-ink" />
          {k % every === 0 && <text x={at(t)} y={y + 21} textAnchor="middle" className={cx(QUIET, "nums")}>{form(t)}</text>}
        </g>
      ))}
      <text x={(from + to) / 2} y={y + 44} textAnchor="middle" className={TEXT}>{label}</text>
    </g>
  );
}

const span = (e: Estimate) => `${e.value.toFixed(1)} (${e.low.toFixed(1)}\u2013${e.high.toFixed(1)})`;

/** Agreement with published models, both programs on the same molecules: share and 95 % interval. */
export function AgreementPlot() {
  const [box, width] = useWidth(600);
  const { rows, tool } = DATA.agreement;
  const narrow = width < 460;
  const left = narrow ? 8 : 126;
  const right = width - (narrow ? 14 : 142);
  const at = scale(0, 100, left, right);
  const line = narrow ? 46 : 30;
  const group = 34 + 2 * line + 10;
  const bottom = rows.length * group + 2;
  return (
    <div ref={box}>
      <svg width={width} height={bottom + 50} className="block max-w-full" role="img" aria-label={rows.map((r) => `${r.measure}, % of ${r.n} ${r.counted}: Barback ${span(r.ours)}, ${tool} ${span(r.theirs)}`).join(". ")}>
        {[0, 25, 50, 75, 100].map((t) => (
          <line key={t} x1={at(t)} x2={at(t)} y1={28} y2={bottom} className="stroke-line" />
        ))}
        {rows.map((row, k) => (
          <g key={row.measure} transform={`translate(0 ${k * group})`}>
            <rect x={0} y={0} width={width} height={28} className="fill-paper" />
            <text x={0} y={19} className={cx(TEXT, "font-semibold")}>
              {row.measure} <tspan className="fill-muted font-normal">(n = {row.n}{narrow ? "" : ` ${row.counted}`})</tspan>
            </text>
            {(["ours", "theirs"] as const).map((who, j) => {
              const e = row[who];
              const top = 34 + j * line;
              const y = narrow ? top + 32 : top + 15;
              return (
                <g key={who}>
                  {narrow && <rect x={0} y={top} width={width} height={21} className="fill-paper" />}
                  <text x={0} y={narrow ? top + 16 : y + 5.5} className={TEXT}>{who === "ours" ? "Barback" : tool}</text>
                  <text x={width} y={narrow ? top + 16 : y + 5.5} textAnchor="end" className={cx(TEXT, "nums")}>{span(e)}</text>
                  <g className={who === "ours" ? "stroke-mark" : "stroke-other"} strokeWidth={2}>
                    <line x1={at(e.low)} x2={at(e.high)} y1={y} y2={y} />
                    <line x1={at(e.low)} x2={at(e.low)} y1={y - 5} y2={y + 5} />
                    <line x1={at(e.high)} x2={at(e.high)} y1={y - 5} y2={y + 5} />
                  </g>
                  <Mark who={who} x={at(e.value)} y={y} />
                </g>
              );
            })}
          </g>
        ))}
        <Across ticks={[0, 25, 50, 75, 100]} at={at} y={bottom} from={left} to={right} label="Share (%), 95 % interval" />
      </svg>
    </div>
  );
}

export interface Pair {
  name: string;
  ours: number;
  theirs: number;
}

/** Two shares of the same rows, in %: a mark for each on one scale, and both numbers beside them. */
export function DotRows({ rows, names, axis, ticks = [0, 25, 50, 75, 100] }: { rows: readonly Pair[]; names: [string, string]; axis: string; ticks?: readonly number[] }) {
  const [box, width] = useWidth(600);
  const beside = 8 + 8.4 * Math.max(...rows.map((r) => r.name.length));
  // the name stands over its row where the scale would become too short beside it
  const narrow = width - beside - 156 < 260;
  const left = narrow ? 8 : beside;
  const right = width - (narrow ? 14 : 156);
  const at = scale(ticks[0], ticks[ticks.length - 1], left, right);
  const line = narrow ? 58 : 34;
  const top = narrow ? 0 : 6;
  const bottom = top + rows.length * line + 4;
  return (
    <div ref={box}>
      <Legend names={names} />
      <svg width={width} height={bottom + 50} className="block max-w-full" role="img" aria-label={rows.map((r) => `${r.name}: ${names[0]} ${r.ours.toFixed(1)} %, ${names[1]} ${r.theirs.toFixed(1)} %`).join(". ")}>
        {ticks.map((t) => (
          <line key={t} x1={at(t)} x2={at(t)} y1={top} y2={bottom} className="stroke-line" />
        ))}
        {rows.map((r, k) => {
          const y = top + k * line + (narrow ? 42 : line / 2);
          const words = narrow ? y - 22 : y + 5.5;
          return (
            <g key={r.name}>
              {narrow && <rect x={0} y={y - 40} width={width} height={25} className="fill-paper" />}
              <text x={0} y={words} className={TEXT}>{r.name}</text>
              <line x1={at(r.ours)} x2={at(r.theirs)} y1={y} y2={y} className="stroke-muted" />
              <Mark who="theirs" x={at(r.theirs)} y={y} />
              <Mark who="ours" x={at(r.ours)} y={y} />
              <Mark who="ours" x={width - 124} y={words - 5.5} r={4.5} />
              <text x={width - 76} y={words} textAnchor="end" className={cx(TEXT, "nums")}>{r.ours.toFixed(1)}</text>
              <Mark who="theirs" x={width - 48} y={words - 5.5} r={4.5} />
              <text x={width} y={words} textAnchor="end" className={cx(TEXT, "nums")}>{r.theirs.toFixed(1)}</text>
            </g>
          );
        })}
        <Across ticks={ticks} at={at} y={bottom} from={left} to={right} label={axis} />
      </svg>
    </div>
  );
}

interface Panel {
  letter: string;
  title: string;
  axis: string;
  ticks: readonly number[];
  form: (v: number) => string;
  /** null where the molecule has nothing to count */
  of: (p: Figures["back"]["rows"][number]["ours"]) => number | null;
}

/** The three measures of the way back. The bond error is the one where the other program is better. */
export const PANELS: readonly Panel[] = [
  { letter: "a", title: "Heavy atoms", axis: "RMSD (nm)", ticks: [0, 0.05, 0.1, 0.15], form: (v) => v.toFixed(2), of: (p) => p.off },
  { letter: "b", title: "Stereocentres", axis: "Inverted (%)", ticks: [0, 25, 50, 75], form: String, of: (p) => (p.centres ? (100 * p.inverted) / p.centres : null) },
  { letter: "c", title: "Bond lengths", axis: "Largest error (nm)", ticks: [0, 0.005, 0.01, 0.015], form: (v) => (v ? v.toFixed(3) : "0"), of: (p) => p.bond },
];

/** The way back on every test molecule: one row a molecule, one panel a measure, less is better in all three. */
export function BackPlot() {
  const [box, width] = useWidth(1200);
  const { rows, tool } = DATA.back;
  const beside = width >= 860;
  const names = 212;
  const gap = 34;
  const each = beside ? (width - names - 2 * gap) / 3 : width - names;
  const line = 28;
  const top = 34;
  const bottom = top + rows.length * line + 4;
  const tall = bottom + 52;
  return (
    <div ref={box}>
      <Legend names={["Barback", tool]} />
      <svg width={width} height={beside ? tall : 3 * (tall + 14)} className="block max-w-full" role="img" aria-label={PANELS.map((p) => `${p.title}, ${p.axis}: ${rows.map((r) => `${moleculeName(r.name)} ${p.of(r.ours)?.toFixed(3) ?? "none"} against ${p.of(r.theirs)?.toFixed(3) ?? "none"}`).join(", ")}`).join(". ")}>
        {PANELS.map((panel, k) => {
          const x0 = names + (beside ? k * (each + gap) : 0);
          const at = scale(panel.ticks[0], panel.ticks[panel.ticks.length - 1], x0 + 8, x0 + each - 20);
          return (
            <g key={panel.letter} transform={`translate(0 ${beside ? 0 : k * (tall + 14)})`}>
              <text x={x0} y={18} className={cx(TEXT, "font-semibold")}>({panel.letter}) {panel.title}</text>
              {rows.map((row, j) => {
                const y = top + j * line + line / 2;
                const ours = panel.of(row.ours);
                const theirs = panel.of(row.theirs);
                return (
                  <g key={row.name}>
                    {(k === 0 || !beside) && <text x={0} y={y + 5.5} className={TEXT}>{moleculeName(row.name)}</text>}
                    <line x1={x0} x2={x0 + each - 12} y1={y} y2={y} className="stroke-line" />
                    {ours === null || theirs === null ? (
                      <>
                        <rect x={x0 + 6} y={y - 10} width={50} height={20} className="fill-paper" />
                        <text x={x0 + 10} y={y + 5.5} className={QUIET}>none</text>
                      </>
                    ) : (
                      <>
                        <Mark who="theirs" x={at(theirs)} y={y}><title>{`${moleculeName(row.name)}, ${tool}: ${panel.form(theirs)}`}</title></Mark>
                        <Mark who="ours" x={at(ours)} y={y}><title>{`${moleculeName(row.name)}, Barback: ${panel.form(ours)}`}</title></Mark>
                      </>
                    )}
                  </g>
                );
              })}
              <Across ticks={panel.ticks} at={at} y={bottom} from={x0} to={x0 + each - 12} label={panel.axis} form={panel.form} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface Dot {
  x: number;
  y: number;
  who: Who;
  says: string;
}

/** The dot nearest to a place on the screen, if one is within `reach` of it. */
export function nearest(dots: readonly { px: number; py: number }[], x: number, y: number, reach: number): number | null {
  let best: number | null = null;
  let least = reach;
  dots.forEach((d, k) => {
    const far = Math.hypot(d.px - x, d.py - y);
    if (far <= least) {
      least = far;
      best = k;
    }
  });
  return best;
}

/** Two values of the same quantity against each other, with the line where they are equal. */
function Parity({ dots, ticks, upTicks = ticks, across, up, names, label }: { dots: Dot[]; ticks: readonly number[]; upTicks?: readonly number[]; across: string; up: string; names: [string, string]; label: string }) {
  const [box, width] = useWidth(560);
  const [held, setHeld] = useState<number | null>(null);
  const side = Math.min(width - 62, 540);
  const left = 52;
  const top = 8;
  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const atX = scale(low, high, left, left + side);
  const tall = Math.min(side, 330);
  const atY = scale(upTicks[0], upTicks[upTicks.length - 1], top + tall, top);
  const placed = dots.map((d) => ({ ...d, px: atX(d.x), py: atY(d.y) }));
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHeld(nearest(placed, e.clientX - r.left, e.clientY - r.top, 24));
  };
  const on = held === null ? null : placed[held];
  return (
    <div ref={box}>
      <Legend names={names} />
      <svg width={left + side + 10} height={top + tall + 52} className="block max-w-full" role="img" aria-label={label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHeld(null)}>
        <line x1={atX(low)} y1={atY(low)} x2={atX(high)} y2={atY(high)} className="stroke-muted" strokeDasharray="5 4" />
        {upTicks.map((t) => (
          <g key={t}>
            <line x1={left - 5} x2={left} y1={atY(t)} y2={atY(t)} className="stroke-ink" />
            <text x={left - 9} y={atY(t) + 5.5} textAnchor="end" className={cx(QUIET, "nums")}>{String(t).replace("-", "\u2212")}</text>
          </g>
        ))}
        <line x1={left} x2={left} y1={top} y2={top + tall} className="stroke-ink" />
        <text transform={`translate(13 ${top + tall / 2}) rotate(-90)`} textAnchor="middle" className={TEXT}>{up}</text>
        {placed.map((d, k) => (
          <Mark key={k} who={d.who} x={d.px} y={d.py} r={k === held ? 7 : 4.5} />
        ))}
        {on && <Mark who={on.who} x={on.px} y={on.py} r={7} />}
        <Across ticks={ticks} at={atX} y={top + tall} from={left} to={left + side} label={across} form={(t) => String(t).replace("-", "\u2212")} />
      </svg>
      {/* one line is kept free, so that nothing moves when a point is read */}
      <p aria-live="polite" className="nums mt-1 min-h-[1lh] text-[16px] leading-snug text-ink">{on ? on.says : <span className="text-muted">Point at a dot, or tap it, to read it.</span>}</p>
    </div>
  );
}

/** Surface areas from Barback against gmx sasa on the same coordinates, nm^2. */
export function AreaPlot() {
  const { atomistic, beads } = DATA.area;
  const dot = (who: Who, what: string) => ([gmx, ours]: [number, number]): Dot => ({ x: gmx, y: ours, who, says: `${what}: gmx sasa ${gmx.toFixed(3)} nm\u00b2, Barback ${ours.toFixed(3)} nm\u00b2` });
  return (
    <Parity
      dots={[...beads.map(dot("theirs", "Beads")), ...atomistic.map(dot("ours", "Atoms"))]}
      ticks={[2, 4, 6, 8, 10]}
      across={"gmx sasa (nm\u00b2)"}
      up={"Barback (nm\u00b2)"}
      names={[`Atomistic (n = ${atomistic.length})`, `Martini 3 (n = ${beads.length})`]}
      label={`Surface area of ${atomistic.length + beads.length} structures by Barback against gmx sasa, all close to the line where both are equal`}
    />
  );
}

/** log P read off the bead types, and from the published simulations, against the measured value. */
export function LogpPlot() {
  const rows = DATA.logp;
  const dot = (who: Who, what: string, value: number, r: Figures["logp"][number]): Dot => ({ x: r.measured, y: value, who, says: `${r.name}: measured ${r.measured.toFixed(2)}, ${what} ${value.toFixed(2)}`.replace(/-(?=\d+\.)/g, "\u2212") });
  return (
    <Parity
      dots={[...rows.map((r) => dot("theirs", "simulated", r.simulated, r)), ...rows.map((r) => dot("ours", "Barback", r.estimate, r))]}
      ticks={[-4, -3, -2, -1, 0, 1]}
      upTicks={[-12, -10, -8, -6, -4, -2, 0, 2]}
      across="Measured log P"
      up="Calculated log P"
      names={["Barback estimate", "Published simulation"]}
      label={`Calculated against measured log P for ${rows.length} molecules, widely scattered around the line where both are equal`}
    />
  );
}

/** What stands under each figure of the validation, on the first screen and on the page of results alike. */
export const CAPTIONS = (() => {
  const { agreement, back, area, logp } = DATA;
  const atoms = percentOff(area.atomistic);
  const beads = percentOff(area.beads);
  const estimated = rmse(logp.map((m) => [m.measured, m.estimate]));
  const simulated = rmse(logp.map((m) => [m.measured, m.simulated]));
  return {
    agreement: `Agreement with published Martini 3 models that Barback never learned from. Both programs got the same ${agreement.molecules} molecules, those of ${agreement.asked} for which ${agreement.tool} gave a model. Further right is better. This is agreement with a published choice, not accuracy of a simulation.`,
    back: `Atoms rebuilt from beads, compared with the atoms the beads were made from: ${back.rows.length} molecules, up to ${back.shapes} conformations each. Further left is better. Half of the stereocentres inverted is what chance gives. ${back.tool} ran without hand-written stereochemistry lines, and has the smaller bond errors because it ends with a force-field relaxation; Barback does not.`,
    area: `Solvent-accessible surface area of the same coordinates in Barback and in GROMACS. Median difference ${atoms.median.toFixed(2)}\u00a0% for atoms and ${beads.median.toFixed(2)}\u00a0% for beads, largest ${Math.max(atoms.most, beads.most).toFixed(2)}\u00a0%. On the dashed line both are equal.`,
    logp: `Octanol\u2013water log P against experiment, ${logp.length} molecules. Root mean square error ${estimated.toFixed(1)} log units for the estimate and ${simulated.toFixed(1)} for the published simulations it was fitted on. Use the estimate for orientation only.`,
  };
})();
