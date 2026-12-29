/**
 * What the first screen shows about Barback itself, as figures with few words: the benchmark against the tool that
 * exists, the way from atoms to a model, the data, the tests, the kinds of model that were tried, the checks and the
 * sources. Every number is read from src/data/provenance.json, which scripts/provenance.ts writes from the
 * validation files; a test fails when the two no longer agree. The long account is on the Models and data screen.
 */
import { ArrowDown, ArrowRight, Check } from "lucide-react";
import type { ReactNode } from "react";
import account from "../data/provenance.json";
import { ANSWER, type Checks, type ComparisonRow, type Provenance, type TrainedModel } from "../lib/provenance";
import { leaders } from "./Models";
import { cx, FOCUS } from "./ui";

const ACCOUNT = account as Provenance;

/** What Barback stands on besides the data sets of the library. */
const BUILT_ON: { name: string; url: string; what: string }[] = [
  { name: "Martini 3 force field", url: "https://github.com/marrink-lab/martini-forcefields", what: "P. C. T. Souza et al., Nat. Methods 2021, 18, 382. Its bead table sets the types and fills the run folder." },
  { name: "Run settings of cgmartini.nl", url: "https://cgmartini.nl", what: "martini_v3.0_prod.mdp of cgmartini.nl; every change is listed in the folder's README." },
  { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov", what: "The 3D structure for a name or SMILES you type." },
];

/** The steps of the page, with a short name for the algorithm of each and the words its account must still hold. */
const FLOW: { from: string; to: string; how: string; file: string; says: string }[] = [
  { from: "Your atoms", to: "Beads", how: "Log-linear scoring", file: "src/data/weights.json", says: "log-linear" },
  { from: "Beads", to: "Bead types", how: "Similar-bead votes + neural network", file: "src/data/typenet.json", says: "graph neural network" },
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

function DuelBar({ name, value, mark, mine }: { name: string; value: number; mark?: number; mine: boolean }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className={cx("text-[17px]", mine ? "font-semibold text-ink" : "text-muted")}>{name}</span>
        <span className={cx("nums leading-none", mine ? "text-[30px] font-semibold text-ink" : "text-[22px] text-muted")}>{pct(value)}</span>
      </div>
      <div className="relative mt-1.5 h-5 rounded bg-line/60">
        <div className={cx("h-full rounded", mine ? "bg-accent" : "bg-muted/70")} style={{ width: width(value) }} />
        {mark !== undefined && <div aria-hidden="true" className="absolute -bottom-1 -top-1 w-[3px] rounded bg-ink" style={{ left: width(mark) }} />}
      </div>
    </div>
  );
}

function Duel({ measure, tool, ours, theirs, mark }: { measure: string; tool: string; ours: number; theirs: number; mark?: number }) {
  return (
    <figure>
      <figcaption className="text-[17.5px] font-semibold text-ink">{measure}</figcaption>
      <div className="mt-2 space-y-2.5">
        <DuelBar name="Barback" value={ours} mark={mark} mine />
        <DuelBar name={tool} value={theirs} mine={false} />
      </div>
      {mark !== undefined && (
        <p className="mt-2 text-[16.5px] leading-snug text-muted">
          Line: similar molecules left out too, <span className="nums">{pct(mark)}</span>.
        </p>
      )}
    </figure>
  );
}

/**
 * The benchmark against the tool that exists already, as two pairs of bars: on the molecules of a library Barback
 * never saw where that was run, otherwise on its own library with each molecule left out.
 */
export function Benchmark() {
  const { against } = ACCOUNT;
  const { answered, unseen } = against;
  return (
    <section aria-label={`Benchmark against ${against.tool}`} className="rounded-xl border border-line bg-side px-5 py-4">
      <div className="grid gap-x-9 gap-y-4 min-[1100px]:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h2 className="text-[24px] font-semibold leading-snug text-ink">
            Barback vs{" "}
            <a href={against.url} target="_blank" rel="noreferrer" className={cx(LINK, "whitespace-nowrap")}>
              {against.tool}
            </a>
          </h2>
          <p className="mt-1.5 text-[17px] leading-snug text-ink">
            {unseen ? (
              <>
                <span className="nums">{unseen.answered.molecules}</span> molecules of a library Barback never saw.
              </>
            ) : (
              <>
                <span className="nums">{answered.molecules}</span> published models, each left out of training first.
              </>
            )}
          </p>
          <p className="mt-1.5 text-[16.5px] leading-snug text-muted">Counts agreement with the published model, not how a model simulates.</p>
          <p className="mt-2.5 text-[17px] leading-snug text-ink">
            Surface areas: <span className="nums font-semibold">{ACCOUNT.checks.sasa.median.toFixed(2)}&nbsp;%</span> from gmx sasa, the median of <span className="nums">{ACCOUNT.checks.sasa.molecules}</span> molecules.
          </p>
        </div>
        {unseen
          ? unseen.answered.rows.map((row) => <Duel key={row.measure} measure={row.measure} tool={against.tool} ours={row.ours} theirs={row.theirs} />)
          : answered.rows.map((row) => <Duel key={row.measure} measure={row.measure} tool={against.tool} ours={row.random} theirs={row.theirs} mark={row.similar} />)}
      </div>
    </section>
  );
}

/** The tools of the table of features, Barback first. */
export const TOOLS = [
  { name: "Barback", url: null },
  { name: ACCOUNT.against.tool, url: ACCOUNT.against.url },
  { name: "backward.py", url: "https://doi.org/10.1021/ct400617g" },
] as const;

/** What each tool does as its public version stands, in the order of TOOLS. A yes says the tool does it, not how well. */
export const FEATURES: readonly { what: string; has: readonly [boolean, boolean, boolean] }[] = [
  { what: "Atoms to Martini 3: mapping and bead types", has: [true, true, false] },
  { what: "Beads back to atoms", has: [true, false, true] },
  { what: "Runs in the browser, nothing to install", has: [true, false, false] },
  { what: "Command line", has: [true, true, true] },
  { what: "MCP server for AI assistants", has: [true, false, false] },
  { what: "GROMACS folder that runs as it is", has: [true, false, false] },
  { what: "Checks each result: geometry, bonds through rings", has: [true, false, false] },
];

/** What Barback does beside the tools that exist already, as a table of ticks. */
export function Features() {
  return (
    <section aria-label="What each tool does" className="rounded-xl border border-line px-5 py-4">
      <h2 className="text-[24px] font-semibold leading-snug text-ink">One tool for both ways</h2>
      {/* relative: the words for screen readers in the cells are placed out of the flow, and must stay inside this scroller */}
      <div className="relative mt-2 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-[17px]">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-3 text-left font-normal text-muted">
                <span className="sr-only">What it does</span>
              </th>
              {TOOLS.map((tool, k) => (
                <th key={tool.name} scope="col" className={cx("w-[9.5rem] whitespace-nowrap px-2 py-2 text-center font-semibold", k === 0 ? "bg-accent/10 text-ink" : "text-muted")}>
                  {tool.url ? (
                    <a href={tool.url} target="_blank" rel="noreferrer" className={LINK}>
                      {tool.name}
                    </a>
                  ) : (
                    tool.name
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((f) => (
              <tr key={f.what} className="border-b border-line last:border-b-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal text-ink">
                  {f.what}
                </th>
                {f.has.map((yes, k) => (
                  <td key={k} className={cx("px-2 py-2 text-center", k === 0 && "bg-accent/10")}>
                    {yes ? <Check aria-hidden="true" strokeWidth={3} className={cx("mx-auto size-5", k === 0 ? "text-accent" : "text-ink")} /> : <span aria-hidden="true" className="text-muted">–</span>}
                    <span className="sr-only">{yes ? "yes" : "no"}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[16.5px] leading-snug text-muted">
        A tick says the tool does it, not how well. {TOOLS[1].name} 0.0.0 and backward.py (Wassenaar et al., 2014) as published. backward.py comes with mapping files for proteins and lipids; Barback takes the atoms of each molecule from a file you give.
      </p>
    </section>
  );
}

function Card({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <figure className="flex flex-col rounded-xl border border-line px-5 py-4">
      <figcaption>
        <h3 className="text-[19px] font-semibold text-ink">{title}</h3>
        <p className="mt-0.5 text-[16.5px] leading-snug text-muted">{note}</p>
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
        <span className="nums text-[34px] font-semibold leading-none text-ink">{molecules.toLocaleString("en-US")}</span>
        <span className="text-[17px] text-ink">
          models, <span className="nums">{beads.toLocaleString("en-US")}</span> beads
        </span>
      </p>
      <ul className="mt-3 space-y-2.5">
        {sets.map((d) => (
          <li key={d.name}>
            <div className="flex items-baseline justify-between gap-3 text-[17px]">
              <a href={d.url} target="_blank" rel="noreferrer" className={LINK}>
                {shortName(d.name)}
              </a>
              <span className="nums text-ink">{d.count.molecules}</span>
            </div>
            <div className="mt-1 h-3 rounded bg-line/60">
              <div className="h-full rounded bg-accent" style={{ width: width(d.count.molecules, most) }} />
            </div>
          </li>
        ))}
      </ul>
      {apart.length > 0 && comparison.otherBeads !== null && (
        <p className="mt-auto pt-3 text-[16.5px] leading-snug text-muted">
          Kept apart as a test: {apart.map((d) => d.name).join(", ")}, <span className="nums">{comparison.otherBeads}</span> beads.
        </p>
      )}
    </Card>
  );
}

/** The way of a molecule through the page: the things are boxes, the algorithms are the arrows between them. */
function FlowFigure() {
  const { checks, models } = ACCOUNT;
  const steps = flow(models);
  const node = "inline-block whitespace-nowrap rounded-lg border border-accent/50 bg-accent/10 px-3 py-1.5 text-[18px] font-semibold text-ink";
  return (
    <Card title="From your atoms to a model" note="The arrows are the algorithms, each with what it learned from.">
      <ol className="mt-4 flex flex-col min-[1100px]:flex-row min-[1100px]:items-center">
        {steps.map((s, k) => (
          <li key={s.to} className="contents">
            {k === 0 && <span className={cx(node, "self-start min-[1100px]:self-auto")}>{s.from}</span>}
            <span className="flex min-w-0 flex-1 items-stretch gap-2 py-1 min-[1100px]:block min-[1100px]:px-3 min-[1100px]:py-0 min-[1100px]:text-center">
              <span className="flex w-7 shrink-0 flex-col items-center min-[1100px]:hidden" aria-hidden="true">
                <span className="w-0.5 flex-1 bg-accent/50" />
                <ArrowDown className="-mt-1 size-5 text-accent" />
              </span>
              <span className="block py-1.5 min-[1100px]:py-0">
                <span className="block text-[17px] leading-snug text-ink min-[1100px]:flex min-[1100px]:min-h-[3rem] min-[1100px]:items-end min-[1100px]:justify-center">{s.how}</span>
                <span className="my-1 hidden items-center min-[1100px]:flex" aria-hidden="true">
                  <span className="h-0.5 flex-1 bg-accent/50" />
                  <ArrowRight className="-ml-2 size-5 shrink-0 text-accent" />
                </span>
                <span className="block text-[16.5px] leading-snug text-muted min-[1100px]:min-h-[3rem]">Learned from {s.learned}</span>
              </span>
            </span>
            <span className={cx(node, "self-start min-[1100px]:self-auto")}>{s.to}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[16.5px] leading-snug text-muted">
        All in your browser: <span className="nums">{checks.speed.rows.map((r) => `${r.molecule.replace(/\s*\(.*$/, "")} ${Math.round(r.ms)} ms`).join(", ")}</span> ({checks.speed.machine}).
      </p>
    </Card>
  );
}

const TESTS: { key: "random" | "similar" | "other"; name: string }[] = [
  { key: "random", name: "A random tenth left out" },
  { key: "similar", name: "Similar molecules left out" },
  { key: "other", name: "A library never seen" },
];

function TestBar({ name, value }: { name: string; value: number }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr_4rem] items-center gap-x-2">
      <span className="text-[16.5px] text-ink">{name}</span>
      <span className="h-3.5 rounded bg-line/60">
        <span className="block h-full rounded bg-accent" style={{ width: width(value) }} />
      </span>
      <span className="nums text-right text-[17px] font-semibold text-ink">{pct(value)}</span>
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
            <h4 className="text-[17.5px] font-semibold text-ink">{t.name}</h4>
            <div className="mt-1 space-y-1">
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
      <ol className="mt-3 space-y-1">
        {rows.map((r) => {
          const here = r.model === ANSWER;
          return (
            <li key={r.model} className={cx("relative overflow-hidden rounded", here ? "bg-accent/15 ring-1 ring-inset ring-accent" : "bg-line/40")}>
              <div aria-hidden="true" className={cx("absolute inset-y-0 left-0", here ? "bg-accent/45" : "bg-muted/25")} style={{ width: width(r.value) }} />
              <div className={cx("relative flex items-baseline justify-between gap-2 px-2 py-1 text-[16.5px] text-ink", here && "font-semibold")}>
                <span>
                  {capital(r.model)}
                  {here && <span className="block font-normal">used in this page</span>}
                </span>
                <span className="nums shrink-0 whitespace-nowrap">{pct(r.value)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {test === "other" && similar && !similar.leads && (
        <p className="mt-3 text-[16.5px] leading-snug text-muted">
          With similar molecules left out, {similar.lead.join(" and ")} leads: <span className="nums">{pct(similar.best)}</span> to <span className="nums">{pct(similar.here)}</span>.
        </p>
      )}
    </Card>
  );
}

/** Four figures: the way from atoms to a model, the data, the tests and the kinds of model that were tried. */
export function Built() {
  return (
    <section aria-label="How Barback was built">
      <h2 className="text-[24px] font-semibold text-ink">How it was built</h2>
      <div className="mt-3 space-y-4">
        <FlowFigure />
        <div className="grid gap-4 min-[1100px]:grid-cols-3">
          <DataFigure />
          <TestsFigure />
          <PickFigure />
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
      <h2 className="text-[24px] font-semibold text-ink">Checked against GROMACS and experiment</h2>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2 min-[1100px]:grid-cols-4">
        {tiles(checks).map((t) => (
          <li key={t.label} className="rounded-xl border border-line px-5 py-4">
            <p className="nums text-[30px] font-semibold leading-none text-ink">{t.value}</p>
            <p className="mt-2 text-[17px] leading-snug text-ink">{t.label}</p>
            <p className="mt-0.5 text-[16.5px] leading-snug text-muted">{t.note}</p>
          </li>
        ))}
        {!checks.bonded && (
          <li className="rounded-xl border border-dashed border-line px-5 py-4">
            <p className="text-[30px] font-semibold leading-none text-muted">Not yet</p>
            <p className="mt-2 text-[17px] leading-snug text-ink">Bond lengths and angles against an atomistic run</p>
          </li>
        )}
      </ul>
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
      <h2 className="text-[19px] font-semibold text-ink">Sources</h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.name}>
            <a href={l.url} target="_blank" rel="noreferrer" title={l.what} className={cx("inline-flex h-9 items-center rounded-lg border border-line px-3 text-[17px] text-ink hover:bg-raised", FOCUS)}>
              {l.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
