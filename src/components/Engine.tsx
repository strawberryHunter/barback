/**
 * How it works: one real molecule on its way through the engine, a figure for every step, and what each version did to
 * the three tests. The molecule comes from validation/walk.json (scripts/walk.ts), the models from
 * src/data/provenance.json, and the history from validation/history.json, which scripts/history.ts reads out of the
 * README table of each version's own commit.
 */
import type { ReactNode } from "react";
import history from "../../validation/history.json";
import account from "../data/provenance.json";
import { MAX_ATOMS } from "../lib/tiles";
import type { Provenance } from "../lib/provenance";
import { BackFigure, ChemistryFigure, CutsFigure, FilesFigure, GroupsFigure, LookupFigure, TypesFigure, WALK } from "./Walk";
import { cx, FOCUS, manyWays, PhoneFold } from "./ui";

const ACCOUNT = account as Provenance;
const REPO = "https://github.com/strawberryHunter/barback/blob/main/";
const many = (n: number) => n.toLocaleString("en-US");

type Test = "random" | "similar" | "other";

/** The three tests: a short name that stands at the end of its line, what was hidden, and how the line is drawn. */
const LINES: { key: Test; name: string; hidden: string; stroke: string; fill: string; text: string }[] = [
  { key: "random", name: "Random", hidden: "a random tenth of the molecules is hidden", stroke: "stroke-accent", fill: "fill-accent", text: "text-accent" },
  { key: "other", name: "Other library", hidden: "a library from other people, which Barback never learns from", stroke: "stroke-ink", fill: "fill-ink", text: "text-ink" },
  { key: "similar", name: "Similar", hidden: "whole families of similar molecules are hidden", stroke: "stroke-muted", fill: "fill-muted", text: "text-muted" },
];

export interface VersionRow {
  version: string;
  commit: string;
  date: string;
  changed: string;
  over: { molecules: number; beads: number } | null;
  mapping: Record<Test, number>;
  type: Record<Test, number>;
}

export const VERSIONS = history.versions as VersionRow[];

/** The model of provenance.json that a step leans on, by the file it ships in. Throws when that model is gone. */
export function model(file: string) {
  const found = ACCOUNT.models.find((m) => m.file === file);
  if (!found) throw new Error(`src/data/provenance.json describes no trained model in ${file}`);
  return found;
}

export interface Step {
  what: string;
  /** what happens, in a sentence or two beside the figure */
  brief: string;
  /** the rest, for whoever wants to know */
  more: string;
  /** the files in the repository that do this step */
  sources: string[];
}

/** The way of one molecule through the engine, step by step, with the counts the shipped models really have. */
export function steps(): Step[] {
  const library = model("src/data/library.json");
  const mapnet = model("src/data/mapnet.json");
  const typenet = model("src/data/typenet.json");
  const trees = model("src/data/typetrees.json");
  const types = trees.kind.match(/(\d+) types/)?.[1];
  if (!types) throw new Error(`the trees are described as "${trees.kind}", which names no count of types`);
  return [
    {
      what: "Work out the chemistry",
      brief: "Your file gives elements, hydrogens and bonds. Barback works out double bonds, charges and rings itself.",
      more: "PDB, GRO, ITP, XYZ, MOL, SDF and MOL2 all end up as the same thing. Bond orders and charges written in the file are not used, so the same molecule in two formats gives the same model.",
      sources: ["src/lib/perceive.ts"],
    },
    {
      what: "Look for a published model",
      brief: "If somebody has published a model of your molecule, you get that one, and the rest is shown beside it for comparison.",
      more: `The molecule is compared atom by atom and bond by bond with ${library.trainedOn}.`,
      sources: ["src/lib/library.ts", "src/lib/graph.ts"],
    },
    {
      what: "Mark every group that could be a bead",
      brief: `Any connected group of up to ${MAX_ATOMS} heavy atoms is a candidate, the good ones and the silly ones.`,
      more: "Each group carries what is in it and what is around it. Two groups may share an atom, as published models do where rings are fused.",
      sources: ["src/lib/tiles.ts"],
    },
    {
      what: "Weigh every way to cover the molecule",
      brief: `There are ${manyWays(WALK.ways)} ways to cover ${WALK.name} with such groups. A graph network scores the groups, and the way with the highest sum wins. The bar is its share among all ways.`,
      more: `The network is a ${mapnet.kind}. It learned from ${mapnet.trainedOn}, whole mappings at a time, so the beads it likes have to fit together. The ways are not listed one by one: they are paths through a small graph, and one pass gives the best of them and the sum over all.`,
      sources: ["src/lib/mapnet.ts", "src/lib/lattice.ts"],
    },
    {
      what: "Name each bead",
      brief: `Two models that learned in different ways each choose among ${types} Martini 3 types. Their mean is the answer.`,
      more: `One is a ${typenet.kind.replace(/, \d+ types$/, "")}, the other ${trees.kind.replace(/, \d+ types$/, "")}. The published beads that look most like yours are shown as evidence and have no vote.`,
      sources: ["src/lib/typenet.ts", "src/lib/typetrees.ts", "src/lib/automap.ts"],
    },
    {
      what: "Write the files",
      brief: "Bonds, constraints, exclusions, charges and virtual sites are filled in, and the files are ready for GROMACS.",
      more: "You also get a run folder in water, a PDF and a short film. With an atomistic trajectory, bond lengths and angles are measured over its frames.",
      sources: ["src/lib/writers.ts", "src/lib/kit.ts"],
    },
  ];
}

const STEPS = steps();

/** What the newest version lost against the one before, a sentence for each test that fell; empty when none did. */
export function fell(versions: readonly VersionRow[]): string[] {
  const [before, now] = versions.slice(-2);
  if (!before || !now) return [];
  return (["mapping", "type"] as const).flatMap((kind) =>
    LINES.filter((l) => now[kind][l.key] < before[kind][l.key]).map(
      (l) => `${kind === "mapping" ? "Mappings" : "Bead types"} in the \u201c${l.name}\u201d test went down, from ${before[kind][l.key].toFixed(1)} to ${now[kind][l.key].toFixed(1)} %.`,
    ),
  );
}

/** px for one percent: the same in every chart, so that a slope means the same in both */
const PER = 4.8;

/** The part of the scale a chart shows: from five below its lowest number to five above its highest, in steps of five. */
export function scaleOf(values: readonly number[]): { low: number; high: number } {
  if (!values.length || values.some((v) => !(v >= 0 && v <= 100))) throw new Error(`shares from 0 to 100 % are needed, not ${values.join(", ")}`);
  return { low: Math.max(0, 5 * Math.floor(Math.min(...values) / 5) - 5), high: Math.min(100, 5 * Math.ceil(Math.max(...values) / 5) + 5) };
}

/** One measure over the versions: a line for each test, every point with its number, and the name at the end of the line. */
function Trend({ title, kind, versions = VERSIONS }: { title: string; kind: "mapping" | "type"; versions?: readonly VersionRow[] }) {
  const { low, high } = scaleOf(versions.flatMap((v) => LINES.map((l) => v[kind][l.key])));
  const tall = (high - low) * PER;
  const x = (k: number) => `${6 + (88 * k) / Math.max(1, versions.length - 1)}%`;
  const y = (value: number) => (high - value) * PER;
  const last = versions[versions.length - 1];
  return (
    <figure className="min-w-0">
      <figcaption className="text-[17px] font-semibold text-ink">{title}</figcaption>
      <div className="mt-2 flex">
        <svg width="100%" height={tall + 24} className="min-w-0 flex-1 overflow-visible" role="img" aria-label={`${title}. ${LINES.map((l) => `${l.name}: ${versions.map((v) => `${v.version} ${v[kind][l.key].toFixed(1)} %`).join(", ")}`).join(". ")}`}>
          {LINES.map((l) => (
            <g key={l.key}>
              {versions.slice(1).map((v, k) => (
                <line key={v.version} x1={x(k)} x2={x(k + 1)} y1={y(versions[k][kind][l.key])} y2={y(v[kind][l.key])} className={l.stroke} strokeWidth={2.5} />
              ))}
              {versions.map((v, k) => (
                <g key={v.version}>
                  {/* open where that version was measured over another number of molecules than the last one */}
                  <circle cx={x(k)} cy={y(v[kind][l.key])} r={4.5} className={cx(l.stroke, v.over?.molecules === last.over?.molecules ? l.fill : "fill-paper")} strokeWidth={2} />
                  <text x={x(k)} y={y(v[kind][l.key]) - 11} textAnchor="middle" fontSize={16} className={cx("nums", l.fill)} fontWeight={k === versions.length - 1 ? 600 : 400}>{v[kind][l.key].toFixed(1)}</text>
                </g>
              ))}
            </g>
          ))}
          {versions.map((v, k) => (
            <text key={v.version} x={x(k)} y={tall + 16} textAnchor="middle" fontSize={16} className="nums fill-muted">{v.version}</text>
          ))}
        </svg>
        <ul className="relative w-[6.6rem] shrink-0 text-[16px] font-semibold" aria-hidden="true">
          {LINES.map((l) => (
            <li key={l.key} className={cx("absolute left-1 -translate-y-1/2 whitespace-nowrap", l.text)} style={{ top: y(last[kind][l.key]) }}>{l.name}</li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

/** A source file as a link into the repository. */
function Source({ file }: { file: string }) {
  return (
    <a className={cx("nums inline-block break-all font-mono text-[16px] text-accent underline underline-offset-2", FOCUS)} href={`${REPO}${file}`} target="_blank" rel="noreferrer">
      {file}
    </a>
  );
}

function More({ text, sources }: { text: string; sources: readonly string[] }) {
  return (
    <details className="group mt-2">
      <summary className={cx("inline-flex min-h-11 cursor-pointer items-center text-[16px] font-medium text-accent underline decoration-1 underline-offset-4 sm:min-h-8", FOCUS)}>More on this step</summary>
      <p className="mt-1 max-w-[60ch] text-[16px] leading-relaxed text-muted">{text}</p>
      <p className="mt-1.5 flex flex-col items-start gap-0.5">
        {sources.map((s) => (
          <Source key={s} file={s} />
        ))}
      </p>
    </details>
  );
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h2 className="font-display text-[26px] leading-tight text-ink sm:text-[32px]">{title}</h2>
      <p className="mt-2 max-w-[62ch] text-[17px] leading-relaxed text-muted">{children}</p>
    </>
  );
}

/** What the three tests said at each version, and what each version changed. */
function History() {
  const last = VERSIONS[VERSIONS.length - 1];
  const other = VERSIONS.filter((v) => v.over && last.over && v.over.molecules !== last.over.molecules);
  const down = fell(VERSIONS);
  return (
    <section aria-label="What each version changed">
      <Heading title="What each version changed">
        Share of answers that are exactly the published ones, for molecules that were hidden first. A few points up or down can be chance.
      </Heading>
      <ul className="mt-3 max-w-[62ch] text-[16px] leading-relaxed text-muted">
        {LINES.map((l) => (
          <li key={l.key}>
            <span className={cx("font-semibold", l.text)}>{l.name}</span>: {l.hidden}.
          </li>
        ))}
      </ul>
      <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-2">
        <Trend title="Mappings found, % of molecules" kind="mapping" />
        <Trend title="Bead types found, % of beads" kind="type" />
      </div>
      {down.length > 0 && (
        <p className="mt-5 max-w-[62ch] border border-line bg-paper px-4 py-3 text-[16px] leading-relaxed text-ink">
          <span className="font-semibold">Not everything went up in {last.version}.</span> {down.join(" ")}
        </p>
      )}
      <ol className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
        {[...VERSIONS].reverse().map((v) => (
          <li key={v.version} className="border-t border-line pt-3">
            <h3 className="text-[17px] font-semibold text-ink">
              {v.version} <span className="nums font-normal text-muted">{v.date}</span>
            </h3>
            <PhoneFold label="What changed">
              <p className="mt-1 text-[16px] leading-relaxed text-muted">{v.changed}</p>
            </PhoneFold>
          </li>
        ))}
      </ol>
      <p className="mt-6 max-w-[62ch] text-[16px] leading-relaxed text-muted">
        {other.map((v) => v.over && last.over && `Open points: ${v.version} was measured over ${many(v.over.molecules)} molecules and ${many(v.over.beads)} beads, the last version over ${many(last.over.molecules)} and ${many(last.over.beads)}. `)}
        Every number is that version's own, read from its README by <Source file="scripts/history.ts" />.
      </p>
    </section>
  );
}

/** The page: one molecule through the engine, the way back, and the history of the three tests. */
export function Engine({ dark, onOpen }: { dark: boolean; onOpen: (file: string) => void }) {
  const { back, speed } = ACCOUNT.checks;
  const figures: ReactNode[] = [
    <ChemistryFigure dark={dark} />,
    <LookupFigure />,
    <GroupsFigure dark={dark} />,
    <CutsFigure dark={dark} />,
    <TypesFigure dark={dark} />,
    <FilesFigure
      dark={dark}
      action={
        <button type="button" onClick={() => onOpen(WALK.input)} className={cx("mt-4 inline-flex h-11 items-center bg-accent px-4 text-[17px] font-semibold text-on-accent hover:opacity-90", FOCUS)}>
          Open {WALK.name} yourself
        </button>
      }
    />,
  ];
  if (figures.length !== STEPS.length) throw new Error(`${STEPS.length} steps but ${figures.length} figures`);
  return (
    <div className="space-y-12 sm:space-y-20">
      <section aria-label={`What happens to ${WALK.name}`}>
        <Heading title={`What happens to ${WALK.name}`}>
          The real output of every step, for a molecule without a published model. It takes well under a second: {speed.rows.map((r) => `${r.molecule.replace(/\s*\(.*$/, "")} ${Math.round(r.ms)} ms`).join(", ")} ({speed.machine}).
        </Heading>
        <ol className="mt-6 border border-line bg-paper sm:mt-8">
          {STEPS.map((s, i) => (
            <li key={s.what} className="grid gap-x-10 gap-y-4 border-t border-line p-4 first:border-t-0 sm:p-6 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:p-8">
              <div>
                <h3 className="text-[20px] font-semibold leading-snug text-ink">
                  {i + 1}. {s.what}
                </h3>
                <p className="mt-1.5 text-[17px] leading-relaxed text-muted">{s.brief}</p>
                <More text={s.more} sources={s.sources} />
              </div>
              <div className="min-w-0 self-center">{figures[i]}</div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="The way back, beads to atoms">
        <Heading title="The way back, beads to atoms">Nothing is learned here. Atoms are placed by geometry, in 3D, and checked. The counts are from {back.molecules} test molecules.</Heading>
        <div className="mt-6 border border-line bg-paper p-4 sm:p-6 lg:p-8">
          <BackFigure
            dark={dark}
            checks={[
              { name: "Stereocentres kept", value: `${back.centres - back.flipped} / ${back.centres}` },
              { name: "Rigid torsions kept", value: `${back.doubles - back.turned} / ${back.doubles}` },
              { name: "Rings threaded", value: String(back.threaded) },
            ]}
          />
          <More text="Each atom starts inside its bead. Then bead offset, bond lengths, handedness, rigid torsions, threaded rings and atoms too close together are checked." sources={["src/lib/backmap/job.ts"]} />
        </div>
      </section>

      <History />
    </div>
  );
}
