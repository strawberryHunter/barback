/**
 * What the first screen shows about Barback itself, as figures with few words: the benchmark against the tool that
 * exists, the way from atoms to a model, the data, the tests, the kinds of model that were tried, the checks and the
 * sources. Every number is read from src/data/provenance.json, which scripts/provenance.ts writes from the
 * validation files; a test fails when the two no longer agree. The long account is on the Models and data screen.
 */
import { ArrowDown, ArrowRight, Check } from "lucide-react";
import type { ReactNode } from "react";
import account from "../data/provenance.json";
import gromacsRuns from "../../validation/gromacs-runs.json";
import { ANSWER, type BackVersus, type Checks, type ComparisonRow, type Provenance, type TrainedModel } from "../lib/provenance";
import { leaders } from "./Models";
import { cx, FOCUS, PhoneFold } from "./ui";

const ACCOUNT = account as Provenance;

/** What Barback stands on besides the data sets of the library. */
const BUILT_ON: { name: string; url: string; what: string }[] = [
  { name: "Martini 3 force field", url: "https://github.com/marrink-lab/martini-forcefields", what: "P. C. T. Souza et al., Nat. Methods 2021, 18, 382. Its bead table sets the types and fills the run folder." },
  { name: "Run settings of cgmartini.nl", url: "https://cgmartini.nl", what: "martini_v3.0_prod.mdp of cgmartini.nl; every change is listed in the folder's README." },
  { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov", what: "The 3D structure for a name or SMILES you type." },
];

/** The steps of the page, with a short name for the algorithm of each and the words its account must still hold. */
const FLOW: { from: string; to: string; how: string; file: string; says: string }[] = [
  { from: "Your atoms", to: "Beads", how: "Neural network over all mappings", file: "src/data/mapnet.json", says: "graph neural network" },
  { from: "Beads", to: "Bead types", how: "Neural network + decision trees", file: "src/data/typenet.json", says: "graph neural network" },
  { from: "Bead types", to: "log P", how: "Ridge regression", file: "src/data/logp.json", says: "ridge regression" },
];

export interface FlowStep {
  from: string;
  to: string;
  how: string;
  learned: string;
}

/** The way of a molecule through the page: what each step turns into what, by which algorithm, learned from what. */
export function flow(models: readonly TrainedModel[]): FlowStep[] {
  return FLOW.map((step) => {
    const model = models.find((m) => m.file === step.file);
    if (!model) throw new Error(`src/data/provenance.json describes no trained model in ${step.file}`);
    if (!model.kind.toLowerCase().includes(step.says)) throw new Error(`${step.file} is described as "${model.kind}", which the first screen calls "${step.how}"`);
    return { from: step.from, to: step.to, how: step.how, learned: model.trainedOn.replace(/ (with|of) .*$/, "") };
  });
}

export interface Tile {
  value: string;
  label: string;
  note: string;
}

/** The checks outside the published models, one number each. */
export function tiles(checks: Checks): Tile[] {
  return [
    { value: `${checks.sasa.median.toFixed(2)}\u00a0%`, label: "Surface area, off from gmx sasa", note: `Median of ${checks.sasa.molecules} molecules` },
    { value: `${checks.back.flipped} of ${checks.back.centres}`, label: "Chiral centres flipped on the way back to atoms", note: `${checks.back.molecules} test systems` },
    { value: checks.logp.estimate.toFixed(1), label: "log P units off experiment", note: `${checks.logp.molecules} metabolites; published simulations ${checks.logp.simulations.toFixed(1)}` },
    ...(checks.bonded
      ? [
          {
            value: `${checks.bonded.plain.angle.toFixed(1)}\u00b0 to ${checks.bonded.measured.angle.toFixed(1)}\u00b0`,
            label: "Angles off the atomistic run: the model as written, then with the terms measured from that run",
            note: `${checks.bonded.molecules.join(", ")}; lengths ${checks.bonded.plain.length.toFixed(3)} to ${checks.bonded.measured.length.toFixed(3)} nm off`,
          },
        ]
      : []),
  ];
}

export interface Badge {
  value: string;
  /** a few words that fit one line beside the number */
  short: string;
  /** the whole of what the number says */
  label: string;
}

/** The first screen's one line about how Barback does: the data, the benchmark and a check, a number each. */
export function badges(account: Pick<Provenance, "data" | "against" | "checks">): Badge[] {
  const models = account.data.reduce((t, d) => t + (d.count?.molecules ?? 0), 0);
  const { against, checks } = account;
  const duel = against.unseen
    ? { ours: against.unseen.answered.rows[0].ours, theirs: against.unseen.answered.rows[0].theirs, on: `${against.unseen.answered.molecules} molecules it never saw` }
    : { ours: against.answered.rows[0].random, theirs: against.answered.rows[0].theirs, on: `${against.answered.molecules} published models, each left out first` };
  return [
    { value: models.toLocaleString("en-US"), short: "published models", label: "published Martini 3 models learned from" },
    { value: `${duel.ours.toFixed(0)}\u00a0% vs ${duel.theirs.toFixed(0)}\u00a0%`, short: `vs ${against.tool}`, label: `${against.tool}: published mapping found, on ${duel.on}` },
    { value: `${checks.sasa.median.toFixed(2)}\u00a0%`, short: "off gmx sasa", label: `from gmx sasa: surface area, median of ${checks.sasa.molecules} molecules` },
  ];
}

/** The first screen's line of numbers; the whole account is one press away, and each number says in full what it is when pointed at. */
export function Badges({ onModels }: { onModels: () => void }) {
  return (
    <section aria-label="How Barback does" className="flex flex-wrap items-center gap-2">
      {badges(ACCOUNT).map((b) => (
        <button key={b.label} type="button" onClick={onModels} title={`${b.value} ${b.label}`} className={cx("card flex h-8 items-baseline gap-1.5 rounded-full border border-line bg-paper px-3 text-left transition-colors hover:border-accent/50 hover:bg-raised", FOCUS)}>
          <span className="nums whitespace-nowrap font-mono text-[16px] font-semibold text-ink">{b.value}</span>
          <span className="whitespace-nowrap text-[16px] text-muted">{b.short}</span>
        </button>
      ))}
      <button type="button" onClick={onModels} className={cx("ml-1 text-[16px] font-medium text-accent hover:underline hover:underline-offset-2", FOCUS)}>
        Benchmark, data and checks
      </button>
    </section>
  );
}

/** The best `n` kinds of model of one test, and the answer of the page after them when it is not among those. */
export function shortlist(rows: ComparisonRow[], test: "similar" | "other", n: number): { model: string; value: number; place: number }[] {
  const all = ranking(rows, test).map((r, k) => ({ ...r, place: k + 1 }));
  return all.filter((r) => r.place <= n || r.model === ANSWER);
}

/** The kinds of model that lead one test, and how the answer of the page does in it. */
export function standing(rows: ComparisonRow[], test: "similar" | "other"): { lead: string[]; best: number; here: number; leads: boolean } | null {
  const lead = leaders(rows, test);
  const page = rows.find((r) => r.model === ANSWER);
  const here = page?.[test];
  if (lead.length === 0 || here === null || here === undefined) return null;
  return { lead, best: rows.find((r) => r.model === lead[0])![test] as number, here, leads: lead.includes(ANSWER) };
}

/** A data set's name as a row of a figure: without the force field's name in front and without the file in brackets. */
export function shortName(name: string): string {
  const short = name.replace(/^Martini 3 /, "").replace(/\s*\([^)]*\)\s*$/, "");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** The kinds of model from the best to the worst in one test; those that were not asked in it are left out. */
export function ranking(rows: ComparisonRow[], test: "similar" | "other"): { model: string; value: number }[] {
  return rows
    .flatMap((r) => (r[test] === null ? [] : [{ model: r.model, value: r[test] as number }]))
    .sort((a, b) => b.value - a.value || a.model.localeCompare(b.model));
}

const pct = (value: number) => `${value.toFixed(1)}\u00a0%`;
const width = (value: number, of = 100) => `${Math.max(0, Math.min(100, (100 * value) / of))}%`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const LINK = cx("text-ink underline decoration-line underline-offset-2 hover:decoration-accent", FOCUS);

function DuelBar({ name, value, mark, mine, text, of }: { name: string; value: number; mark?: number; mine: boolean; text?: string; of?: number }) {
  return (
    // on a phone the name, the bar and the number stand in one line; from sm the bar runs under the two.
    // A number with its unit (text) is wider, and stands beside the shorter names.
    <div className={cx("grid items-center gap-x-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-3", text ? "grid-cols-[5.25rem_minmax(0,1fr)_6.75rem]" : "grid-cols-[7.25rem_minmax(0,1fr)_5.25rem]")}>
      <span className={cx("text-[16px]", mine ? "font-semibold text-ink" : "text-muted")}>{name}</span>
      <span className={cx("nums whitespace-nowrap text-right leading-none max-sm:order-last", mine ? "font-display text-[22px] text-ink sm:text-[28px]" : "font-mono text-[16px] text-muted")}>{text ?? pct(value)}</span>
      <div className="relative h-2.5 overflow-hidden rounded-sm bg-raised sm:col-span-2 sm:mt-2 sm:h-2">
        <div
          className={cx("h-full rounded-sm", mine ? "bg-accent" : "bg-muted/45")}
          style={{ width: width(value, of) }}
        />
        {mark !== undefined && <div aria-hidden="true" className="absolute -bottom-0.5 -top-0.5 w-[2px] bg-accent" style={{ left: width(mark) }} />}
      </div>
    </div>
  );
}

function Duel({ measure, tool, ours, theirs, mark }: { measure: string; tool: string; ours: number; theirs: number; mark?: number }) {
  return (
    <figure className="flex flex-col justify-between border-t border-line pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
      <figcaption className="text-[16px] font-semibold leading-snug text-ink">{measure}</figcaption>
      <div className="mt-3 space-y-2.5">
        <DuelBar name="Barback" value={ours} mark={mark} mine />
        <DuelBar name={tool} value={theirs} mine={false} />
      </div>
      {mark !== undefined && (
        <p className="mt-2.5 text-[16px] leading-snug text-muted">
          Line: similar molecules left out, <span className="nums font-mono">{pct(mark)}</span>.
        </p>
      )}
    </figure>
  );
}

/**
 * The benchmark against the tool that exists already, as two pairs of bars: on the molecules of a library Barback
 * never saw where that was run, otherwise on its own library with each molecule left out.
 */
export function Benchmark({ compact = false }: { compact?: boolean } = {}) {
  const { against } = ACCOUNT;
  const { answered, unseen } = against;
  const modelTotal = ACCOUNT.data.reduce((t, d) => t + (d.count?.molecules ?? 0), 0);
  const bars = unseen
    ? unseen.answered.rows.map((row) => <Duel key={row.measure} measure={row.measure} tool={against.tool} ours={row.ours} theirs={row.theirs} />)
    : answered.rows.map((row) => <Duel key={row.measure} measure={row.measure} tool={against.tool} ours={row.random} theirs={row.theirs} mark={row.similar} />);
  return (
    <section aria-label={`Benchmark against ${against.tool}`} className="flex h-full flex-col justify-between gap-5 rounded-xl border border-line bg-paper p-4 sm:p-6">
      <div className={cx("grid gap-6", compact ? "grid-cols-1 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:items-start" : "lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_minmax(0,1fr)] lg:items-stretch")}>
        <div>
          <h3 className="font-display text-[22px] leading-tight text-ink">
            Barback vs{" "}
            <a href={against.url} target="_blank" rel="noreferrer" className={cx(LINK, "whitespace-nowrap")}>
              {against.tool}
            </a>
          </h3>
          <p className="mt-2 max-w-[44ch] text-[16px] leading-relaxed text-muted">
            {unseen ? (
              <>
                <span className="nums font-mono font-medium text-ink">{unseen.answered.molecules}</span> published models Barback never saw. Agreement with them, not simulation quality.
              </>
            ) : (
              <>
                <span className="nums font-mono font-medium text-ink">{answered.molecules}</span> published models, each left out in turn.
              </>
            )}
          </p>
          {!compact && (
            <p className="mt-2 font-mono text-[16px] text-muted">
              <span className="nums text-ink">{modelTotal.toLocaleString("en-US")}</span> models · <span className="whitespace-nowrap"><span className="nums text-ink">{ACCOUNT.checks.sasa.median.toFixed(2)}&nbsp;%</span> vs gmx sasa</span>
            </p>
          )}
        </div>
        {compact ? <div className="grid gap-4 sm:gap-5 sm:border-t sm:border-line sm:pt-5 sm:grid-cols-2 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 sm:[&>*:first-child]:border-l-0 sm:[&>*:first-child]:pl-0">{bars}</div> : bars}
      </div>
      {compact && unseen && (
        <p className="border-t border-line pt-4 text-[16px] leading-relaxed text-muted">
          Counted where {against.tool} gave a model: <span className="nums font-mono text-ink">{unseen.answered.molecules}</span> of <span className="nums font-mono text-ink">{unseen.all.molecules}</span> molecules. Longer bar is better.
        </p>
      )}
    </section>
  );
}

/** One figure of the strip under the first screen's drawing: the number as it is shown and what it counts. */
export interface ProofItem {
  num: string;
  label: string;
  /** the same in a few words, for a phone */
  short: string;
}

/**
 * The four figures of the first screen, read from the measured account so that they follow the validation files:
 * the benchmark, the surface areas, the stereocentres after backmapping and the size of the library.
 */
export function proof(account: Provenance): ProofItem[] {
  const { against, checks, data } = account;
  const lead = against.unseen ? { row: against.unseen.answered.rows[0], n: against.unseen.answered.molecules, set: "unseen molecules" } : null;
  const own = against.answered.rows[0];
  if (!lead?.row && !own) throw new Error(`the account holds no comparison with ${against.tool} to show on the first screen`);
  const models = data.reduce((t, d) => t + (d.count?.molecules ?? 0), 0);
  return [
    lead?.row
      ? { num: `${lead.row.ours.toFixed(1)}%`, label: `Same mapping as the published model, on ${lead.n} ${lead.set}. ${against.tool}: ${lead.row.theirs.toFixed(1)}%.`, short: `mapped as published, unseen molecules (${against.tool}: ${lead.row.theirs.toFixed(1)}%)` }
      : { num: `${own.random.toFixed(1)}%`, label: `Same mapping as the published model, on ${against.answered.molecules} molecules left out in turn. ${against.tool}: ${own.theirs.toFixed(1)}%.`, short: `mapped as published, each left out in turn (${against.tool}: ${own.theirs.toFixed(1)}%)` },
    { num: `${checks.sasa.median.toFixed(2)}%`, label: `Median difference in surface area from gmx sasa, over ${checks.sasa.molecules} molecules.`, short: "median difference in surface area from gmx sasa" },
    { num: `${checks.back.flipped} / ${checks.back.centres}`, label: `Stereocentres flipped after backmapping, over ${checks.back.molecules} test molecules.`, short: "stereocentres flipped on the way back to atoms" },
    { num: models.toLocaleString("en-US"), label: "Published Martini 3 models in the library, searchable by name.", short: "published models to search by name" },
  ];
}

/** The figures of the first screen as the shipped account gives them. */
export const PROOF: ProofItem[] = proof(ACCOUNT);

/** One pair of bars of the comparison on the way back: the number for each tool, what the bar says and how it is to be read. */
export interface BackPair {
  measure: string;
  /** the length of each bar and what the longest bar stands for */
  ours: number;
  theirs: number;
  of: number;
  /** the number in words beside each bar */
  oursText: string;
  theirsText: string;
  /** what stands under the bars: the counts, or how to read a bar where less is better */
  note: string;
}

/** The three pairs of bars for another tool of the way back: right hands and rigid torsions in %, and the distance from the answer in nm. */
export function backPairs(versus: BackVersus): BackPair[] {
  const kept = (wrong: number, count: number, what: string) => {
    if (count <= 0) throw new Error(`the comparison with ${versus.tool} on the way back counts no ${what}`);
    return (100 * (count - wrong)) / count;
  };
  const share = (side: BackVersus["ours"], part: "hands" | "torsions") => (part === "hands" ? kept(side.flipped, side.centres, "stereocentres") : kept(side.turned, side.doubles, "rigid torsions"));
  const counts = (side: BackVersus["ours"], part: "hands" | "torsions") => (part === "hands" ? `${side.centres - side.flipped} of ${side.centres}` : `${side.doubles - side.turned} of ${side.doubles}`);
  const nm = (v: number) => `${v.toFixed(3)}\u00a0nm`;
  return [
    ...(["hands", "torsions"] as const).map((part) => ({
      measure: part === "hands" ? "Stereocentres with the right hand" : "Double bonds, amides and acids on the right side",
      ours: share(versus.ours, part),
      theirs: share(versus.theirs, part),
      of: 100,
      oursText: pct(share(versus.ours, part)),
      theirsText: pct(share(versus.theirs, part)),
      note: `${counts(versus.ours, part)} against ${counts(versus.theirs, part)}. Longer bar is better.`,
    })),
    {
      measure: "Heavy atoms, distance from the answer",
      ours: versus.ours.off,
      theirs: versus.theirs.off,
      of: Math.max(versus.ours.off, versus.theirs.off),
      oursText: nm(versus.ours.off),
      theirsText: nm(versus.theirs.off),
      note: "Root mean square per shape, mean of the molecules. Shorter bar is better.",
    },
  ];
}

/**
 * The benchmark on the way back against the tool that exists for it: the same beads of the same test molecules in,
 * the atoms that come out judged by the same checks. Draws nothing until that comparison was run.
 */
export function BackBenchmark() {
  const versus = ACCOUNT.checks.backward;
  if (!versus) return null;
  return (
    <section aria-label={`Benchmark against ${versus.tool}`} className="flex flex-col gap-5 rounded-xl border border-line bg-paper p-4 sm:p-6">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,17rem)_repeat(3,minmax(0,1fr))] lg:items-stretch">
        <div>
          <h3 className="font-display text-[22px] leading-tight text-ink">
            Barback vs{" "}
            <a href={versus.url} target="_blank" rel="noreferrer" className={cx(LINK, "whitespace-nowrap")}>
              {versus.tool}
            </a>
          </h3>
          <p className="mt-2 max-w-[36ch] text-[16px] leading-relaxed text-muted">
            Beads back to atoms: <span className="nums font-mono font-medium text-ink">{versus.molecules}</span> test molecules, <span className="nums font-mono font-medium text-ink">{versus.asked / versus.molecules}</span> shapes each, the same beads in.
          </p>
        </div>
        {backPairs(versus).map((pair) => {
          return (
            <figure key={pair.measure} className="flex flex-col justify-between border-t border-line pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <figcaption className="text-[16px] font-semibold leading-snug text-ink">{pair.measure}</figcaption>
                </div>
                <div className="mt-3 space-y-2.5">
                  <DuelBar name="Barback" value={pair.ours} of={pair.of} text={pair.oursText} mine />
                  <DuelBar name={versus.tool} value={pair.theirs} of={pair.of} text={pair.theirsText} mine={false} />
                </div>
              </div>
              <p className="mt-2.5 text-[16px] leading-snug text-muted">{pair.note}</p>
            </figure>
          );
        })}
      </div>
      <PhoneFold label={`How it was compared, and where ${versus.tool} is better`} className="border-t border-line pt-1 sm:pt-4">
        <div className="grid gap-x-10 gap-y-3 text-[16px] leading-relaxed text-muted lg:grid-cols-2">
        <p>
          {versus.tool} got a map written by one rule in the style of its own maps, without the hand-written lines on stereocentres and double bonds that its maps can carry: Barback reads those from the one structure it is given.
        </p>
        <p>
          <span className="nums font-mono text-ink">{versus.came}</span> of{" "}
        <span className="nums font-mono text-ink">{versus.asked}</span> {versus.tool} runs gave atoms within {versus.tries} tries. Its bond lengths are the closer ones, <span className="nums font-mono text-ink">{versus.theirs.bond.toFixed(3)}</span> nm at worst against{" "}
        <span className="nums font-mono text-ink">{versus.ours.bond.toFixed(3)}</span> nm, because it ends with a force-field relaxation ({versus.forcefield.split(" (")[0]} here).
        </p>
        </div>
      </PhoneFold>
    </section>
  );
}

/** The tools of the table of features, Barback first. */
export const TOOLS = [
  { name: "Barback", url: null },
  { name: ACCOUNT.against.tool, url: ACCOUNT.against.url },
  { name: "Backward", url: "https://github.com/Tsjerk/Backward" },
  { name: "CG2AT2", url: "https://github.com/owenvickery/cg2at" },
  { name: "cg2all", url: "https://github.com/huhlim/cg2all" },
] as const;

type Has = readonly [boolean, boolean, boolean, boolean, boolean];

/** What each tool does as its public version and its README stand, in the order of TOOLS. A yes says the tool does it, not how well. */
export const FEATURES: readonly { what: string; has: Has }[] = [
  { what: "Atoms to Martini 3: mapping and bead types", has: [true, true, false, false, false] },
  { what: "Beads back to atoms", has: [true, false, true, true, true] },
  { what: "Back to atoms for any molecule, from one structure of it", has: [true, false, false, false, false] },
  { what: "Runs in the browser, nothing to install", has: [true, false, false, false, false] },
  { what: "Command line", has: [true, true, true, true, true] },
  { what: "MCP server for AI assistants", has: [true, false, false, false, false] },
  { what: "GROMACS folder that runs as it is", has: [true, false, false, true, false] },
  { what: "Checks each result: geometry, bonds through rings", has: [true, false, false, true, false] },
];

/** Which of the other tools do a thing too, in words: what a phone shows in place of the columns. */
export function alsoBy(has: Has): string {
  const others = TOOLS.filter((_, k) => k > 0 && has[k]).map((tool) => tool.name);
  if (!others.length) return "Only Barback";
  return others.length === TOOLS.length - 1 ? "All of them do" : `Also ${others.join(", ")}`;
}

/** What Barback does beside the tools that exist already: a table of ticks, or on a phone a list with the others named. */
export function Features() {
  return (
    <section aria-label="What each tool does">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 sm:mb-6">
        <h3 className="font-display text-[28px] leading-tight text-ink sm:text-[38px]">
          Beside the other tools
        </h3>
        <p className="text-[16px] text-muted">
          <span className="sm:hidden">What Barback does, and who else does it. Not how well.</span>
          <span className="max-sm:hidden">A tick says the tool does it, not how well.</span> Read from each tool&apos;s public version and README.
        </p>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-paper sm:hidden">
        {FEATURES.map((f) => (
          <li key={f.what} className="px-4 py-2.5 text-[16px] leading-snug">
            <span className="block text-ink">{f.what}</span>
            <span className={cx("block", alsoBy(f.has) === "Only Barback" ? "font-semibold text-accent" : "text-muted")}>{alsoBy(f.has)}</span>
          </li>
        ))}
      </ul>
      {/* relative: the words for screen readers in the cells are placed out of the flow, and must stay inside this scroller */}
      <div className="relative hidden overflow-x-auto rounded-xl border border-line bg-paper sm:block">
        <table className="w-full min-w-[58rem] border-collapse text-[16px]">
          <thead>
            <tr className="border-b border-line bg-side/70">
              <th scope="col" className="px-5 py-3.5 text-left text-[16px] font-semibold text-ink">
                What it does
              </th>
              {TOOLS.map((tool, k) => (
                <th key={tool.name} scope="col" className={cx("w-[8.5rem] whitespace-nowrap px-4 py-3.5 text-center text-[16px]", k === 0 ? "bg-accent/[0.08] font-semibold text-accent" : "font-medium text-muted")}>
                  {tool.url ? (
                    <a href={tool.url} target="_blank" rel="noreferrer" className={cx("text-muted hover:text-ink hover:underline hover:underline-offset-2", FOCUS)}>
                      {tool.name}
                    </a>
                  ) : (
                    tool.name
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {FEATURES.map((f) => (
              <tr key={f.what} className="transition-colors hover:bg-side/35">
                <th scope="row" className="px-5 py-3.5 text-left font-normal text-ink">
                  {f.what}
                </th>
                {f.has.map((yes, k) => (
                  <td key={k} className={cx("px-4 py-3.5 text-center", k === 0 && "bg-accent/[0.045]")}>
                    {yes ? (
                      k === 0 ? (
                        <span aria-hidden="true" className="inline-grid size-5 place-items-center rounded bg-accent text-on-accent">
                          <Check className="size-3" strokeWidth={2.75} />
                        </span>
                      ) : (
                        <Check aria-hidden="true" strokeWidth={2} className="mx-auto size-4 text-muted" />
                      )
                    ) : (
                      <span aria-hidden="true" className="text-muted/35">—</span>
                    )}
                    <span className="sr-only">{yes ? "yes" : "no"}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3.5 max-w-[92ch] text-[16px] leading-relaxed text-muted">
        On the way back, Backward needs a map written for each molecule and CG2AT2 a fragment entry for each residue; cg2all is for proteins, and has a demo page that runs on a server.
      </p>
    </section>
  );
}

/** A fold of this screen on a phone: a bordered row, whose figure loses its own frame when it opens. */
const PHONE_PART = "max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:bg-paper max-sm:[&>button]:px-4 max-sm:[&_figure]:border-0 max-sm:[&_figure]:px-4 max-sm:[&_figure]:pb-4 max-sm:[&_figure]:pt-0 max-sm:[&_h3]:sr-only";

function Card({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <figure className="flex flex-col rounded-lg border border-line bg-paper p-4 sm:p-5">
      <figcaption>
        <h3 className="text-[18px] font-semibold text-ink">{title}</h3>
        <p className="mt-0.5 text-[16px] leading-snug text-muted">{note}</p>
      </figcaption>
      {children}
    </figure>
  );
}

/** The data sets of the library, a bar each by the number of molecules. */
function DataFigure() {
  const { data, comparison } = ACCOUNT;
  const sets = data.flatMap((d) => (d.count ? [{ ...d, count: d.count }] : [])).sort((a, b) => b.count.molecules - a.count.molecules);
  const molecules = sets.reduce((t, d) => t + d.count.molecules, 0);
  const beads = sets.reduce((t, d) => t + d.count.beads, 0);
  const most = Math.max(1, ...sets.map((d) => d.count.molecules));
  const apart = data.filter((d) => d.state === "test only");
  return (
    <Card title="The data it learned from" note={`Published Martini 3 models of ${sets.length} open data sets.`}>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="nums font-mono text-[26px] font-semibold leading-none text-ink">{molecules.toLocaleString("en-US")}</span>
        <span className="text-[16px] text-muted">
          models, <span className="nums font-mono text-ink">{beads.toLocaleString("en-US")}</span> beads
        </span>
      </p>
      <ul className="mt-3 space-y-2">
        {sets.map((d) => (
          <li key={d.name}>
            <div className="flex items-baseline justify-between gap-3 text-[16px]">
              <a href={d.url} target="_blank" rel="noreferrer" className={LINK}>
                {shortName(d.name)}
              </a>
              <span className="nums font-mono text-[16px] text-ink">{d.count.molecules}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-sm bg-raised">
              <div className="h-full rounded-sm bg-accent" style={{ width: width(d.count.molecules, most) }} />
            </div>
          </li>
        ))}
      </ul>
      {apart.length > 0 && comparison.otherBeads !== null && (
        <p className="mt-auto pt-3 text-[16px] leading-snug text-muted">
          Kept apart as a test: {apart.map((d) => d.name).join(", ")}, <span className="nums font-mono">{comparison.otherBeads}</span> beads.
        </p>
      )}
    </Card>
  );
}

/** The way of a molecule through the page: the things are boxes, the algorithms are the arrows between them. */
function FlowFigure() {
  const { checks, models } = ACCOUNT;
  const steps = flow(models);
  const node = "inline-block whitespace-nowrap rounded-md border border-line bg-side px-3 py-1.5 text-[17px] font-semibold text-ink";
  return (
    <Card title="From your atoms to a model" note="The arrows are the algorithms, each with what it learned from.">
      <ol className="mt-4 flex flex-col min-[1100px]:flex-row min-[1100px]:items-center">
        {steps.map((s, k) => (
          <li key={s.to} className="contents">
            {k === 0 && <span className={cx(node, "self-start min-[1100px]:self-auto")}>{s.from}</span>}
            <span className="flex min-w-0 flex-1 items-stretch gap-2 py-1 min-[1100px]:block min-[1100px]:px-3 min-[1100px]:py-0 min-[1100px]:text-center">
              <span className="flex w-6 shrink-0 flex-col items-center min-[1100px]:hidden" aria-hidden="true">
                <span className="w-0.5 flex-1 bg-line" />
                <ArrowDown className="-mt-1 size-4 text-muted" />
              </span>
              <span className="block py-1 min-[1100px]:py-0">
                <span className="block text-[16px] font-medium leading-snug text-ink min-[1100px]:flex min-[1100px]:min-h-[2.4rem] min-[1100px]:items-end min-[1100px]:justify-center">{s.how}</span>
                <span className="my-1 hidden items-center min-[1100px]:flex" aria-hidden="true">
                  <span className="h-px flex-1 bg-line" />
                  <ArrowRight className="-ml-1.5 size-4 shrink-0 text-muted" />
                </span>
                <span className="block text-[16px] leading-snug text-muted min-[1100px]:min-h-[2.2rem]">Learned from {s.learned}</span>
              </span>
            </span>
            <span className={cx(node, "self-start min-[1100px]:self-auto")}>{s.to}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[16px] leading-snug text-muted">
        All in your browser: <span className="nums font-mono">{checks.speed.rows.map((r) => `${r.molecule.replace(/\s*\(.*$/, "")} ${Math.round(r.ms)} ms`).join(", ")}</span> ({checks.speed.machine}).
      </p>
    </Card>
  );
}

export const TESTS: { key: "random" | "similar" | "other"; name: string }[] = [
  { key: "random", name: "A random tenth left out" },
  { key: "similar", name: "Similar molecules left out" },
  { key: "other", name: "A library never seen" },
];

/** One share of a test as a bar with its name and its number. */
export function TestBar({ name, value }: { name: string; value: number }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-x-2">
      <span className="text-[16px] text-muted">{name}</span>
      <span className="h-2 overflow-hidden rounded-sm bg-raised">
        <span className="block h-full rounded-sm bg-accent" style={{ width: width(value) }} />
      </span>
      <span className="nums text-right font-mono text-[16px] font-semibold text-ink">{pct(value)}</span>
    </div>
  );
}

/** How what the page uses does when molecules are left out: bead types and mappings that come out as published. */
function TestsFigure() {
  const { comparison, mapping } = ACCOUNT;
  const page = comparison.rows.find((r) => r.model === ANSWER);
  if (!page) throw new Error(`the comparison of models has no row "${ANSWER}"`);
  const tests = TESTS.filter((t) => page[t.key] !== null && mapping[t.key] !== null);
  return (
    <Card title="Tested on what it had not seen" note="Share that comes out as published.">
      <ul className="mt-3 flex flex-1 flex-col justify-between gap-3.5">
        {tests.map((t) => (
          <li key={t.key}>
            <h4 className="text-[16px] font-semibold text-ink">{t.name}</h4>
            <div className="mt-1.5 space-y-1.5">
              <TestBar name="Bead types" value={page[t.key] as number} />
              <TestBar name="Mappings" value={mapping[t.key] as number} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The kinds of model that were tried: the best five of one test. */
function PickFigure() {
  const { comparison } = ACCOUNT;
  const test = comparison.otherBeads === null ? "similar" : "other";
  const rows = shortlist(comparison.rows, test, 5);
  const similar = standing(comparison.rows, "similar");
  return (
    <Card title={`Picked from ${comparison.rows.length} kinds of model`} note={test === "other" ? "Right bead type on the library never seen: the best five." : "Right bead type with similar molecules left out: the best five."}>
      <ol className="mt-3 space-y-1.5">
        {rows.map((r) => {
          const here = r.model === ANSWER;
          return (
            <li key={r.model} className={cx("relative overflow-hidden rounded-md", here ? "bg-ink/[0.06] ring-1 ring-inset ring-ink/30" : "bg-raised/60")}>
              <div aria-hidden="true" className={cx("absolute inset-y-0 left-0", here ? "bg-ink/15" : "bg-muted/15")} style={{ width: width(r.value) }} />
              <div className={cx("relative flex items-baseline justify-between gap-2 px-2.5 py-1.5 text-[16px] text-ink", here && "font-semibold")}>
                <span>
                  {capital(r.model)}
                  {here && <span className="ml-1.5 text-[16px] font-medium text-muted">(in use)</span>}
                </span>
                <span className="nums shrink-0 whitespace-nowrap font-mono">{pct(r.value)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {test === "other" && similar && !similar.leads && (
        <p className="mt-3 text-[16px] leading-snug text-muted">
          With similar molecules left out, {similar.lead.join(" and ")} leads: <span className="nums font-mono">{pct(similar.best)}</span> to <span className="nums font-mono">{pct(similar.here)}</span>.
        </p>
      )}
    </Card>
  );
}

/** Four figures: the way from atoms to a model, the data, the tests and the kinds of model that were tried. */
export function Built() {
  const { comparison, data } = ACCOUNT;
  const learned = data.reduce((t, d) => t + (d.count?.molecules ?? 0), 0);
  const similar = standing(comparison.rows, "similar");
  const lead = `Picked from ${comparison.rows.length} kinds of model${similar && !similar.leads ? `; ${similar.lead.join(" and ")} leads one test` : ""}`;
  return (
    <section aria-label="How Barback was built">
      <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-ink">How it was built</h2>
      <div className="mt-3 flex flex-col gap-2.5 sm:gap-4">
        <PhoneFold label="From your atoms to a model" className={PHONE_PART}>
          <FlowFigure />
        </PhoneFold>
        {/* on a phone the three stand in one column, the tests first and open */}
        <div className="grid gap-2.5 max-sm:order-first sm:gap-4 lg:grid-cols-3">
          <PhoneFold label={`The data it learned from: ${learned.toLocaleString("en-US")} models`} className={cx(PHONE_PART, "sm:contents max-sm:order-2")} inner="sm:contents">
            <DataFigure />
          </PhoneFold>
          <TestsFigure />
          <PhoneFold label={lead} className={cx(PHONE_PART, "sm:contents max-sm:order-3")} inner="sm:contents">
            <PickFigure />
          </PhoneFold>
        </div>
      </div>
    </section>
  );
}

/** What was checked outside the published models, a number each. */
export function Checked() {
  const { checks } = ACCOUNT;
  return (
    <section aria-label="Checks against GROMACS and experiment">
      <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-ink">Checked against GROMACS and experiment</h2>
      <ul className="mt-3 grid gap-4 max-sm:gap-0 max-sm:divide-y max-sm:divide-line max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:bg-paper sm:grid-cols-2 lg:grid-cols-4">
        {tiles(checks).map((t) => (
          <li key={t.label} className="card px-4 py-3 max-sm:!shadow-none sm:rounded-xl sm:border sm:border-line sm:bg-paper sm:p-4">
            <p className="nums font-mono text-[22px] font-semibold leading-none text-ink sm:text-[24px]">{t.value}</p>
            <p className="mt-1.5 text-[16px] font-medium leading-snug text-ink sm:mt-2">{t.label}</p>
            <p className="mt-0.5 text-[16px] leading-snug text-muted">{t.note}</p>
          </li>
        ))}
        {!checks.bonded && (
          <li className="rounded-xl border border-dashed border-line bg-paper/60 p-4">
            <p className="text-[22px] font-semibold leading-none text-muted">Not yet</p>
            <p className="mt-2 text-[16px] leading-snug text-ink">Bond lengths and angles against an atomistic run</p>
          </li>
        )}
      </ul>

      <PhoneFold label={`GROMACS runs: ${gromacsRuns.runs.filter((r) => r.mdFinished).length} of ${gromacsRuns.runs.length} molecules ran to the end`} className={cx(PHONE_PART, "mt-2.5 sm:mt-5")}>
        <p className="px-4 text-[16px] leading-snug text-muted sm:hidden">
          GROMACS {gromacsRuns.gmxVersion.split("-")[0]}, energy minimisation, then {gromacsRuns.mdPs} ps MD at {gromacsRuns.dtFs} fs.
        </p>
        <ul className="mt-2 divide-y divide-line border-t border-line sm:hidden">
          {gromacsRuns.runs.map((r) => (
            <li key={r.molecule} className="px-4 py-2 text-[16px] leading-snug">
              <span className="flex items-baseline justify-between gap-3 font-medium text-ink">
                {r.molecule} <span className="text-accent">{r.mdFinished ? "ok" : "fail"}</span>
              </span>
              <span className="text-muted">
                {r.beads} beads, charge {r.charge > 0 ? `+${r.charge}` : r.charge}, {r.water.toLocaleString("en-US")} water beads, {r.boxNm.toFixed(2)} nm box, Fmax {r.emFmax !== null ? `${r.emFmax.toFixed(1)} kJ/mol/nm` : "not read"}, {r.lincsWarnings} LINCS warnings
              </span>
            </li>
          ))}
        </ul>
      <div className="overflow-hidden rounded-none border-y border-t-2 border-b-line border-t-ink bg-paper max-sm:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line bg-side/40 px-5 py-3.5">
          <h3 className="text-[17px] font-semibold text-ink">GROMACS run stability</h3>
          <p className="font-mono text-[16px] text-muted">
            GROMACS {gromacsRuns.gmxVersion.split("-")[0]} · EM + {gromacsRuns.mdPs} ps MD ({gromacsRuns.dtFs} fs)
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-[16px]">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th scope="col" className="px-5 py-2.5 font-medium">Molecule</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Beads</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Charge</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Water</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Box (nm)</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">EM Fmax</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">MD</th>
                <th scope="col" className="px-5 py-2.5 text-right font-medium">LINCS warnings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80">
              {gromacsRuns.runs.map((r) => (
                <tr key={r.molecule} className="hover:bg-side/30">
                  <th scope="row" className="px-5 py-2.5 text-left font-medium text-ink">{r.molecule}</th>
                  <td className="nums px-3 py-2.5 text-right font-mono text-ink">{r.beads}</td>
                  <td className="nums px-3 py-2.5 text-right font-mono text-muted">{r.charge > 0 ? `+${r.charge}` : r.charge}</td>
                  <td className="nums px-3 py-2.5 text-right font-mono text-muted">{r.water.toLocaleString("en-US")}</td>
                  <td className="nums px-3 py-2.5 text-right font-mono text-muted">{r.boxNm.toFixed(2)}</td>
                  <td className="nums px-3 py-2.5 text-right font-mono text-ink">{r.emFmax !== null ? r.emFmax.toFixed(1) : "–"}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-accent">{r.mdFinished ? "ok" : "fail"}</td>
                  <td className="nums px-5 py-2.5 text-right font-mono font-medium text-ink">{r.lincsWarnings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </PhoneFold>
    </section>
  );
}

/** What Barback stands on, as names that lead to the source; what each one is for is on the Models and data screen. */
export function Sources() {
  const { data } = ACCOUNT;
  const links = [
    ...BUILT_ON.slice(0, 1),
    ...data.filter((d) => d.state === "in the models").map((d) => ({ name: shortName(d.name), url: d.url, what: `${d.holds}${d.cite ? `; ${d.cite}` : ""}.` })),
    ...BUILT_ON.slice(1),
    ...data.filter((d) => d.state === "test only").map((d) => ({ name: `${d.name} (test only)`, url: d.url, what: "Test only: nothing of it is in the page or in a model." })),
  ];
  return (
    <section aria-label="Sources">
      <h2 className="text-[17px] font-semibold text-ink max-sm:hidden">Sources</h2>
      <PhoneFold label="Sources" className={PHONE_PART}>
      <ul className="flex flex-wrap gap-2 max-sm:px-4 max-sm:pb-4 sm:mt-2">
        {links.map((l) => (
          <li key={l.name}>
            <a href={l.url} target="_blank" rel="noreferrer" title={l.what} className={cx("card inline-flex h-8 items-center rounded-full border border-line bg-paper px-3 text-[16px] text-ink transition-colors hover:border-accent/50 hover:bg-raised", FOCUS)}>
              {l.name}
            </a>
          </li>
        ))}
      </ul>
      </PhoneFold>
    </section>
  );
}
