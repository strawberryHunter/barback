/**
 * What the first screen shows about Barback itself, as figures: the benchmark against the tool that exists, the
 * data it learned from, the way from atoms to a model with what was trained for each step, the kinds of model that
 * were tried, and the sources. Every number is read from src/data/provenance.json, which scripts/provenance.ts
 * writes from the validation files; a test fails when the two no longer agree.
 */
import { ArrowDown, ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import account from "../data/provenance.json";
import { ANSWER, type ComparisonRow, type Provenance, type TrainedModel, type VersusRow } from "../lib/provenance";
import { leaders } from "./Models";
import { cx, FOCUS } from "./ui";

const ACCOUNT = account as Provenance;

/** What Barback stands on besides the data sets of the library. */
const BUILT_ON: { name: string; url: string; what: string }[] = [
  { name: "Martini 3 force field", url: "https://github.com/marrink-lab/martini-forcefields", what: "P. C. T. Souza et al., Nat. Methods 2021, 18, 382. Its bead table sets the types and fills the run folder." },
  { name: "Run settings", url: "https://cgmartini.nl", what: "martini_v3.0_prod.mdp of cgmartini.nl; every change is listed in the folder's README." },
  { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov", what: "The 3D structure for a name or SMILES you type." },
];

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

function model(file: string): TrainedModel {
  const found = ACCOUNT.models.find((m) => m.file === file);
  if (!found) throw new Error(`src/data/provenance.json describes no trained model in ${file}`);
  return found;
}

function DuelBar({ name, value, mark, mine }: { name: string; value: number; mark?: number; mine: boolean }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className={cx("text-[16px]", mine ? "font-semibold text-ink" : "text-muted")}>{name}</span>
        <span className={cx("nums leading-none", mine ? "text-[30px] font-semibold text-ink" : "text-[21px] text-muted")}>{pct(value)}</span>
      </div>
      <div className="relative mt-1.5 h-5 rounded bg-line/60">
        <div className={cx("h-full rounded", mine ? "bg-accent" : "bg-muted/70")} style={{ width: width(value) }} />
        {mark !== undefined && <div aria-hidden="true" className="absolute -bottom-1 -top-1 w-[3px] rounded bg-ink" style={{ left: width(mark) }} />}
      </div>
    </div>
  );
}

function Duel({ row, tool }: { row: VersusRow; tool: string }) {
  return (
    <figure>
      <figcaption className="text-[16.5px] font-semibold text-ink">{row.measure}</figcaption>
      <div className="mt-2 space-y-2.5">
        <DuelBar name="Barback" value={row.random} mark={row.similar} mine />
        <DuelBar name={tool} value={row.theirs} mine={false} />
      </div>
      <p className="mt-2.5 text-[15.5px] leading-snug text-muted">
        The line at <span className="nums">{pct(row.similar)}</span>: Barback when the molecules similar to the asked one are left out too.
      </p>
    </figure>
  );
}

/** The benchmark against the tool that exists already, as two pairs of bars. */
export function Benchmark() {
  const { against } = ACCOUNT;
  const { answered, all } = against;
  return (
    <section aria-label={`Benchmark against ${against.tool}`} className="rounded-xl border border-line bg-side px-5 py-5">
      <div className="grid gap-x-9 gap-y-5 min-[1100px]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h2 className="text-[22px] font-semibold leading-snug text-ink">
            Benchmark against{" "}
            <a href={against.url} target="_blank" rel="noreferrer" className={cx(LINK, "whitespace-nowrap")}>
              {against.tool}
            </a>
          </h2>
          <p className="mt-2 text-[16px] leading-relaxed text-ink">
            Both were asked for the same <span className="nums">{answered.molecules}</span> published Martini 3 models. Barback had each molecule taken out of everything it learned from first.
          </p>
        </div>
        {answered.rows.map((row) => (
          <Duel key={row.measure} row={row} tool={against.tool} />
        ))}
      </div>
      <p className="mt-4 border-t border-line pt-3 text-[15.5px] leading-relaxed text-muted">
        These are the molecules {against.tool} gave a model for. It gave none for <span className="nums">{all.molecules - answered.molecules}</span> more of at most 25 heavy atoms, the size it is made
        for; over all <span className="nums">{all.molecules}</span> it has <span className="nums">{all.rows.map((r) => pct(r.theirs)).join(" and ")}</span>, Barback{" "}
        <span className="nums">{all.rows.map((r) => pct(r.random)).join(" and ")}</span>. What is counted is agreement with the published models: Barback learned from published models and{" "}
        {against.tool} works from rules, so the bars show how well each reproduces them, not how well a model simulates.
      </p>
    </section>
  );
}

function Card({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <figure className="rounded-xl border border-line px-5 py-4">
      <figcaption>
        <h3 className="text-[18px] font-semibold text-ink">{title}</h3>
        <p className="mt-0.5 text-[15.5px] leading-snug text-muted">{note}</p>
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
  const held = data.filter((d) => d.state === "held, not used yet");
  return (
    <Card title="The data it learned from" note={`Published Martini 3 models from ${sets.length} open data sets, by number of molecules.`}>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="nums text-[34px] font-semibold leading-none text-ink">{molecules.toLocaleString("en-US")}</span>
        <span className="text-[16px] text-ink">
          models, <span className="nums">{beads.toLocaleString("en-US")}</span> beads
        </span>
      </p>
      <ul className="mt-3 space-y-2.5">
        {sets.map((d) => (
          <li key={d.name}>
            <div className="flex items-baseline justify-between gap-3 text-[16px]">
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
      <p className="mt-3.5 text-[15.5px] leading-relaxed text-muted">
        {apart.length > 0 && comparison.otherBeads !== null && (
          <>
            Kept apart as a test: <span className="nums">{comparison.otherBeads}</span> beads of {apart.map((d) => d.name).join(", ")}, which is in no model.{" "}
          </>
        )}
        {held.length > 0 && <>Held and not used yet: {held.map((d) => d.name).join(", ")}.</>}
      </p>
    </Card>
  );
}

/** The way of a molecule through the page, with the trained model of each step: across on a wide screen, down on a narrow one. */
function FlowFigure() {
  const { checks } = ACCOUNT;
  const mapping = model("src/data/weights.json");
  const votes = model("src/data/library.json");
  const network = model("src/data/typenet.json");
  const partition = model("src/data/logp.json");
  const steps: { at: string; how: string; from: string }[] = [
    { at: "Your atoms", how: capital(mapping.kind), from: mapping.trainedOn },
    { at: "Beads", how: `${capital(votes.kind)}; ${network.kind}`, from: network.trainedOn },
    { at: "Bead types", how: capital(partition.kind), from: partition.trainedOn },
  ];
  const node = "inline-block whitespace-nowrap rounded-lg border border-accent/50 bg-accent/10 px-3 py-1 text-[16.5px] font-semibold text-ink";
  return (
    <Card title="From your atoms to a model" note="Three steps, each with the algorithm that does it and what that algorithm learned from.">
      <ol className="mt-3 min-[1100px]:grid min-[1100px]:grid-cols-[repeat(3,minmax(0,1fr))_auto] min-[1100px]:gap-x-3">
        {steps.map((s) => (
          <li key={s.at}>
            <div className="flex items-center gap-2">
              <span className={node}>{s.at}</span>
              <span className="hidden h-0.5 flex-1 bg-accent/50 min-[1100px]:block" />
              <ArrowRight className="-ml-3 hidden size-5 shrink-0 text-accent min-[1100px]:block" aria-hidden="true" />
            </div>
            <div className="grid grid-cols-[1.75rem_1fr] gap-x-2 py-1.5 min-[1100px]:block min-[1100px]:py-0">
              <div className="flex flex-col items-center min-[1100px]:hidden">
                <span className="w-0.5 flex-1 bg-accent/50" />
                <ArrowDown className="-mt-1 size-5 text-accent" aria-hidden="true" />
              </div>
              <p className="py-1 text-[15.5px] leading-snug text-ink min-[1100px]:pr-5 min-[1100px]:pt-2.5">
                {s.how}
                <span className="block text-muted">Learned from {s.from}.</span>
              </p>
            </div>
          </li>
        ))}
        <li>
          <span className={node}>log P of the model</span>
        </li>
      </ol>
      <p className="mt-3 text-[15.5px] leading-relaxed text-muted">
        All of it runs in your browser. Time for one molecule on {checks.speed.machine}:{" "}
        <span className="nums">{checks.speed.rows.map((r) => `${r.molecule.replace(/\s*\(.*$/, "")} ${Math.round(r.ms)} ms`).join(", ")}</span>.
      </p>
    </Card>
  );
}

const TESTS: { key: "random" | "similar" | "other"; name: string; means: (other: number | null) => string }[] = [
  { key: "random", name: "A random tenth left out", means: () => "A tenth of the library is taken out, the rest teaches, the tenth is asked." },
  { key: "similar", name: "Similar molecules left out", means: () => "Whole groups of similar molecules go out together: closer to a molecule nobody has modelled." },
  { key: "other", name: "A library never seen", means: (other) => `${other} beads of molecules that are in no model of Barback.` },
];

function TestBar({ name, value }: { name: string; value: number }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr_4rem] items-center gap-x-2">
      <span className="text-[15.5px] text-ink">{name}</span>
      <span className="h-3.5 rounded bg-line/60">
        <span className="block h-full rounded bg-accent" style={{ width: width(value) }} />
      </span>
      <span className="nums text-right text-[16px] font-semibold text-ink">{pct(value)}</span>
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
    <Card title="Tested on what it had not seen" note="Share that comes out as published, for the molecules that were left out.">
      <ul className="mt-3 space-y-4">
        {tests.map((t) => (
          <li key={t.key}>
            <h4 className="text-[16.5px] font-semibold text-ink">{t.name}</h4>
            <p className="text-[15.5px] leading-snug text-muted">{t.means(comparison.otherBeads)}</p>
            <div className="mt-1.5 space-y-1">
              <TestBar name="Bead types" value={page[t.key] as number} />
              <TestBar name="Mappings" value={mapping[t.key] as number} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3.5 text-[15.5px] leading-relaxed text-muted">A bead type counts when the atoms of the bead are given; a mapping counts when every bead holds the published atoms.</p>
    </Card>
  );
}

/** The kinds of model that were tried, ranked by one test. */
function PickFigure({ onModels }: { onModels: () => void }) {
  const { comparison } = ACCOUNT;
  const test = comparison.otherBeads === null ? "similar" : "other";
  const rows = ranking(comparison.rows, test);
  const similar = standing(comparison.rows, "similar");
  return (
    <Card
      title={`Picked from ${comparison.rows.length} kinds of model`}
      note={
        test === "other"
          ? `Beads that get their published type, on the ${comparison.otherBeads} beads of the library never seen.`
          : "Beads that get their published type when whole groups of similar molecules are left out."
      }
    >
      <ol className="mt-3 space-y-1">
        {rows.map((r) => {
          const here = r.model === ANSWER;
          return (
            <li key={r.model} className={cx("relative overflow-hidden rounded", here ? "bg-accent/15 ring-1 ring-inset ring-accent" : "bg-line/40")}>
              <div aria-hidden="true" className={cx("absolute inset-y-0 left-0", here ? "bg-accent/45" : "bg-muted/25")} style={{ width: width(r.value) }} />
              <div className={cx("relative flex items-baseline justify-between gap-2 px-2 py-1 text-[15.5px] text-ink", here && "font-semibold")}>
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
        <p className="mt-3 text-[15.5px] leading-relaxed text-muted">
          No kind leads every test: with similar molecules left out, {similar.lead.join(" and ")} names <span className="nums">{pct(similar.best)}</span>, what is used here{" "}
          <span className="nums">{pct(similar.here)}</span>.
        </p>
      )}
      <button type="button" onClick={onModels} className={cx("mt-2 text-left text-[16px] text-accent underline underline-offset-2", FOCUS)}>
        All {comparison.rows.length} in every test, the data and the saved models
      </button>
    </Card>
  );
}

/** Four figures: the way from atoms to a model, the data, the tests and the kinds of model that were tried. */
export function Built({ onModels }: { onModels: () => void }) {
  return (
    <section aria-label="How Barback was built">
      <h2 className="text-[22px] font-semibold text-ink">How it was built</h2>
      <div className="mt-3 space-y-4">
        <FlowFigure />
        <div className="grid gap-4 min-[1100px]:grid-cols-3">
          <DataFigure />
          <TestsFigure />
          <PickFigure onModels={onModels} />
        </div>
      </div>
    </section>
  );
}

/** What was checked outside the published models, and the sources. */
export function Sources() {
  const { checks, data } = ACCOUNT;
  const item = (name: string, url: string, what: string) => (
    <li key={name}>
      <a href={url} target="_blank" rel="noreferrer" className={LINK}>
        {name}
      </a>
      . {what}
    </li>
  );
  return (
    <section aria-label="Checks and sources" className="grid gap-x-10 gap-y-7 min-[1100px]:grid-cols-2">
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Checked against GROMACS and experiment</h2>
        <ul className="mt-2 space-y-1.5 text-[16px] leading-relaxed text-ink">
          <li>
            Surface area: <span className="nums">{checks.sasa.median.toFixed(2)} %</span> from gmx sasa (median of <span className="nums">{checks.sasa.molecules}</span> molecules, at most{" "}
            <span className="nums">{checks.sasa.largest.toFixed(2)} %</span>).
          </li>
          <li>
            Atoms put back on beads: <span className="nums">{checks.back.flipped}</span> of <span className="nums">{checks.back.centres}</span> chiral centres flipped,{" "}
            <span className="nums">{checks.back.turned}</span> of <span className="nums">{checks.back.doubles}</span> double bonds turned, <span className="nums">{checks.back.threaded}</span> bonds
            through a ring, over <span className="nums">{checks.back.molecules}</span> test molecules.
          </li>
          <li>
            log P read off the bead types: <span className="nums">{checks.logp.estimate.toFixed(1)}</span> log units from the measured value (root mean square,{" "}
            <span className="nums">{checks.logp.molecules}</span> metabolites); the published simulations of the same models are <span className="nums">{checks.logp.simulations.toFixed(1)}</span> off.
          </li>
          <li className="text-muted">Bond lengths and angles are not compared with an atomistic run yet.</li>
        </ul>
      </div>
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Sources</h2>
        <ul className="mt-2 space-y-1.5 text-[15.5px] leading-relaxed text-muted">
          {BUILT_ON.slice(0, 1).map((b) => item(b.name, b.url, b.what))}
          {data.filter((d) => d.state === "in the models").map((d) => item(d.name, d.url, `${d.holds}${d.cite ? `; ${d.cite}` : ""}.`))}
          {BUILT_ON.slice(1).map((b) => item(b.name, b.url, b.what))}
          {data.filter((d) => d.state === "test only").map((d) => item(d.name, d.url, "Test only: nothing of it is in the page or in a model."))}
        </ul>
      </div>
    </section>
  );
}
