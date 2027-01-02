/**
 * The results of the validation: both ways against the program that exists for each, the checks outside the published
 * models, the kinds of model that were tried, the data and the models that ship. Everything shown is read from
 * src/data/provenance.json and src/data/figures.json, which scripts/ write from the files in validation/.
 */
import type { ReactNode } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import account from "../data/provenance.json";
import { ANSWER, type BackVersus, type ComparisonRow, type Provenance, type Unlike } from "../lib/provenance";
import { AgreementPlot, AreaPlot, BackPlot, CAPTIONS, DotRows, LogpPlot, Numbered } from "./Figures";
import { shortName, TESTS } from "./Standing";
import { cx, LINK, LIST, Part, TABLE, TERMS } from "./ui";

const ACCOUNT = account as Provenance;
const many = (n: number) => n.toLocaleString("en-US");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What Barback stands on besides the data sets of the library. */
const BUILT_ON: { name: string; url: string; what: string }[] = [
  { name: "Martini 3 force field", url: "https://github.com/marrink-lab/martini-forcefields", what: "P. C. T. Souza et al., Nat. Methods 2021, 18, 382. Its bead table sets the types and fills the run folder." },
  { name: "Run settings of cgmartini.nl", url: "https://cgmartini.nl", what: "martini_v3.0_prod.mdp of cgmartini.nl; every change is listed in the folder's README." },
  { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov", what: "The 3D structure for a name or SMILES you type." },
];

type Test = (typeof TESTS)[number]["key"];

/** The models with the highest number in one test; more than one when they tie. */
export function leaders(rows: ComparisonRow[], test: Test): string[] {
  const values = rows.map((r) => r[test]).filter((v): v is number => v !== null);
  if (values.length === 0) return [];
  const best = Math.max(...values);
  return rows.filter((r) => r[test] === best).map((r) => r.model);
}

/** How the page does on the beads that it can look up nowhere: those without an equal one among the beads learned from. */
export function unlikeWords(unlike: Unlike): string {
  const part = ({ beads, right }: { beads: number; right: number }, where: string) => `${right.toFixed(1)} % of ${beads.toLocaleString("en-US")} ${where}`;
  const parts = [part(unlike.random, "in random folds"), part(unlike.similar, "with similar molecules left out"), ...(unlike.other ? [part(unlike.other, "on the other data set")] : [])];
  return `Many beads occur in several molecules with the same surroundings, and those are easy. Of the beads that have no equal among those learned from, the page names as published ${parts.join(", ")}.`;
}

/** One measure of a comparison on a phone, where the columns of the table do not fit: what is counted, then each number with its name. */
export function MeasureRows({ rows }: { rows: { title: string; values: { name: string; value: number | null; strong?: boolean }[] }[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.title} className="py-2 text-[16px] leading-snug">
          <span className="block font-medium text-ink">{r.title}</span>
          {r.values.map((v) => (
            <span key={v.name} className={cx("mt-0.5 flex items-baseline justify-between gap-3", v.strong ? "font-semibold text-ink" : "text-muted")}>
              <span>{v.name}</span>
              <span className="whitespace-nowrap tabular-nums">{v.value === null ? "not asked" : `${v.value.toFixed(1)} %`}</span>
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

export interface BackRow {
  measure: string;
  ours: string;
  theirs: string;
  /** who is better in this row */
  best: "ours" | "theirs" | null;
}

/** The way back in totals beside another tool: what kept its hand and its side, and the distances in nm. */
export function backRows(versus: BackVersus): BackRow[] {
  const kept = (side: BackVersus["ours"], part: "hands" | "torsions") => {
    const [count, wrong] = part === "hands" ? [side.centres, side.flipped] : [side.doubles, side.turned];
    if (count <= 0) throw new Error(`the comparison with ${versus.tool} on the way back counts no ${part === "hands" ? "stereocentres" : "rigid torsions"}`);
    return { share: (count - wrong) / count, text: `${count - wrong} of ${count} (${((100 * (count - wrong)) / count).toFixed(1)}\u00a0%)` };
  };
  const better = (ours: number, theirs: number): BackRow["best"] => (ours === theirs ? null : ours > theirs ? "ours" : "theirs");
  const shares = (["hands", "torsions"] as const).map((part): BackRow => {
    const [ours, theirs] = [kept(versus.ours, part), kept(versus.theirs, part)];
    return { measure: part === "hands" ? "Stereocentres with the right hand" : "Double bonds, amides and acids on the right side", ours: ours.text, theirs: theirs.text, best: better(ours.share, theirs.share) };
  });
  const lengths = ([["Heavy-atom RMSD, mean (nm)", "off"], ["Largest error of a bond length (nm)", "bond"]] as const).map(([measure, key]): BackRow => ({ measure, ours: versus.ours[key].toFixed(3), theirs: versus.theirs[key].toFixed(3), best: better(versus.theirs[key], versus.ours[key]) }));
  return [...shares, ...lengths];
}

const TH = "py-2 pr-4 font-semibold";
const TD = "py-1.5 pr-4 font-normal";
const NUMBER = "nums py-1.5 pl-3 text-right";

/** The table of totals for the way back, and how the other tool was run. */
export function BackTotals({ label }: { label: string }) {
  const versus = ACCOUNT.checks.backward;
  if (!versus) return null;
  return (
    <Numbered
      label={label}
      data="validation/backward.json"
      caption={`Totals of the same runs: ${versus.molecules} molecules, ${versus.asked / versus.molecules} conformations each. The better value is bold. ${versus.tool} gave atoms in ${versus.came} of ${versus.asked} runs within ${versus.tries} tries.`}
    >
      <table className={TABLE}>
        <thead>
          <tr className="border-b border-ink align-bottom">
            <th scope="col" className={TH}>Measure</th>
            <th scope="col" className={cx(TH, "text-right")}>Barback</th>
            <th scope="col" className="py-2 text-right font-semibold">
              <a href={versus.url} target="_blank" rel="noreferrer" className={LINK}>{versus.tool}</a>
            </th>
          </tr>
        </thead>
        <tbody>
          {backRows(versus).map((r) => (
            <tr key={r.measure} className="align-bottom">
              <th scope="row" className={TD}>{r.measure}</th>
              <td className={cx("nums py-1.5 pr-4 text-right", r.best === "ours" && "font-semibold")}>{r.ours}</td>
              <td className={cx("nums py-1.5 text-right", r.best === "theirs" && "font-semibold")}>{r.theirs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 max-w-[72ch] text-[16px] leading-[1.5] text-muted">
        {versus.tool} got a map written by one rule in the style of its own maps, without the hand-written lines on stereocentres and double bonds that its maps can carry: Barback reads those from the one structure it is given. Its relaxation used {versus.forcefield.split(" (")[0]}.
      </p>
    </Numbered>
  );
}

/** Both programs on both libraries, every share in full. */
function Against() {
  const { against } = ACCOUNT;
  const { unseen, answered, all } = against;
  const blank = (rows: { measure: string; ours: number; theirs: number }[]) => rows.map((r) => ({ measure: r.measure, theirs: r.theirs, ours: r.ours, similar: null }));
  const full = (rows: typeof answered.rows) => rows.map((r) => ({ measure: r.measure, theirs: r.theirs, ours: r.random, similar: r.similar }));
  const groups = [
    ...(unseen
      ? [
          { title: `Library never seen (M3-Bible), ${unseen.answered.molecules} molecules that ${against.tool} answered`, rows: blank(unseen.answered.rows) },
          { title: `Library never seen, all ${unseen.all.molecules} molecules`, rows: blank(unseen.all.rows) },
        ]
      : []),
    { title: `Barback's own library, ${answered.molecules} molecules that ${against.tool} answered`, rows: full(answered.rows) },
    { title: `Barback's own library, all ${all.molecules} molecules`, rows: full(all.rows) },
  ];
  return (
    <Numbered
      label="Table 1"
      data="validation/automartini.json"
      caption={`Share (%) that comes out as in the published model, for molecules of at most 25 heavy atoms, the size ${against.tool} is made for. In Barback's own library each molecule was taken out of everything it learned from first: a random tenth at a time, or whole groups of similar molecules together. Among all molecules, one without a model counts as nothing found.`}
    >
      <div className={cx(LIST, "sm:hidden")}>
        {groups.map((g) => (
          <div key={g.title} className="border-b border-line pt-2.5 last:border-b-0">
            <h3 className="font-semibold">{g.title}</h3>
            <MeasureRows
              rows={g.rows.map((r) => ({
                title: r.measure,
                values: [{ name: "Barback", value: r.ours, strong: true }, ...(r.similar === null ? [] : [{ name: "Barback, similar left out", value: r.similar }]), { name: against.tool, value: r.theirs }],
              }))}
            />
          </div>
        ))}
      </div>
      <div className="overflow-x-auto max-sm:hidden">
        <table className={cx(TABLE, "min-w-[38rem]")}>
          <thead>
            <tr className="border-b border-ink align-bottom">
              <th scope="col" className={TH}>Counted</th>
              <th scope="col" className="w-[10rem] py-2 pl-3 text-right font-semibold">
                <a href={against.url} target="_blank" rel="noreferrer" className={LINK}>{against.tool}</a>
              </th>
              <th scope="col" className="w-[8rem] py-2 pl-3 text-right font-semibold">Barback</th>
              <th scope="col" className="w-[10rem] py-2 pl-3 text-right font-semibold">Barback, similar left out</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.title}>
              <tr>
                <th scope="colgroup" colSpan={4} className="pb-1 pt-3 font-['STIX_Two_Text'] text-[18px] font-normal italic">{g.title}</th>
              </tr>
              {g.rows.map((r) => (
                <tr key={r.measure}>
                  <th scope="row" className={cx(TD, "pl-4")}>{r.measure}</th>
                  <td className={NUMBER}>{r.theirs.toFixed(1)}</td>
                  <td className={NUMBER}>{r.ours.toFixed(1)}</td>
                  <td className={NUMBER}>{r.similar === null ? <span className="text-muted">not applicable</span> : r.similar.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Numbered>
  );
}

/** What each molecule of the GROMACS runs was and how it ended. */
export function Runs() {
  const ended = gromacsRuns.runs.filter((r) => r.mdFinished).length;
  const charge = (q: number) => (q > 0 ? `+${q}` : String(q).replace("-", "\u2212"));
  return (
    <Numbered
      label="Table 3"
      data="validation/gromacs-runs.json"
      caption={`Models run as written in GROMACS ${gromacsRuns.gmxVersion.split("-")[0]}: energy minimisation, then ${gromacsRuns.mdPs} ps of dynamics in water with a ${gromacsRuns.dtFs} fs time step. ${ended} of ${gromacsRuns.runs.length} molecules ran to the end. Fmax is the largest force after the minimisation.`}
    >
      <ul className={cx(LIST, "divide-y divide-line sm:hidden")}>
        {gromacsRuns.runs.map((r) => (
          <li key={r.molecule} className="py-2">
            <span className="block font-medium">{r.molecule}</span>
            <span className="text-muted">
              {r.beads} beads, charge {charge(r.charge)}, {many(r.water)} water beads, {r.boxNm.toFixed(2)} nm box, Fmax {r.emFmax !== null ? `${r.emFmax.toFixed(1)} kJ/mol/nm` : "not read"}, {r.lincsWarnings} LINCS warnings, {r.mdFinished ? "finished" : "stopped"}
            </span>
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto max-sm:hidden">
        <table className={cx(TABLE, "min-w-[48rem]")}>
          <thead>
            <tr className="border-b border-ink align-bottom">
              <th scope="col" className={TH}>Molecule</th>
              {["Beads", "Charge (e)", "Water beads", "Box (nm)", "Fmax (kJ/mol/nm)", "LINCS warnings", "Finished"].map((name) => (
                <th key={name} scope="col" className="py-2 pl-3 text-right font-semibold">{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gromacsRuns.runs.map((r) => (
              <tr key={r.molecule}>
                <th scope="row" className={TD}>{r.molecule}</th>
                {[r.beads, charge(r.charge), many(r.water), r.boxNm.toFixed(2), r.emFmax !== null ? r.emFmax.toFixed(1) : "not read", r.lincsWarnings, r.mdFinished ? "yes" : "no"].map((v, k) => (
                  <td key={k} className={NUMBER}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Numbered>
  );
}

/** Every kind of model that was asked to name bead types, in the three tests. */
function Kinds() {
  const { comparison } = ACCOUNT;
  const tests = TESTS.filter((t) => t.key !== "other" || comparison.otherBeads !== null);
  const best = new Map(tests.map((t) => [t.key, leaders(comparison.rows, t.key)]));
  const name = (r: ComparisonRow) => `${capital(r.model)}${r.model === ANSWER ? " (in use)" : ""}`;
  return (
    <>
      <Numbered
        label="Table 4"
        caption={`Share (%) of published beads that get their published type when the atoms of the bead are given, by kind of model. The highest number of each test is bold. ${tests.map((t) => `${t.name}: ${(best.get(t.key) ?? []).join(" and ")}`).join(". ")}.`}
      >
        <div className={cx(LIST, "sm:hidden")}>
          <MeasureRows rows={comparison.rows.map((r) => ({ title: name(r), values: tests.map((t) => ({ name: t.name, value: r[t.key], strong: best.get(t.key)?.includes(r.model) })) }))} />
        </div>
        <div className="overflow-x-auto max-sm:hidden">
          <table className={cx(TABLE, "min-w-[38rem]")}>
            <thead>
              <tr className="border-b border-ink align-bottom">
                <th scope="col" className={TH}>Kind of model</th>
                {tests.map((t) => (
                  <th key={t.key} scope="col" className="w-[10rem] py-2 pl-3 text-right font-semibold">{t.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparison.rows.map((r) => (
                <tr key={r.model}>
                  <th scope="row" className={TD}>{name(r)}</th>
                  {tests.map((t) => {
                    const value = r[t.key];
                    return <td key={t.key} className={cx(NUMBER, best.get(t.key)?.includes(r.model) && "font-semibold")}>{value === null ? "not asked" : value.toFixed(1)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Numbered>
      <div className="mt-3 max-w-[78ch] space-y-2 text-[16px] leading-[1.5] text-muted">
        <p>
          {comparison.molecules} published molecules with {many(comparison.beads)} beads of {comparison.types} types.
          {comparison.otherBeads !== null && ` The library never seen has ${comparison.otherBeads} beads of molecules that Barback's does not hold (M3-Bible); the models are trained on the whole of Barback's library for it.`}
        </p>
        <p>{unlikeWords(comparison.unlike)}</p>
      </div>
    </>
  );
}

function DataSets() {
  const { data } = ACCOUNT;
  const sets = data.flatMap((d) => (d.count ? [d.count] : []));
  const sum = (key: "molecules" | "beads") => sets.reduce((t, c) => t + c[key], 0);
  return (
    <Numbered label="Table 5" caption={`Data sets and what each was used for. The ones in the models hold ${many(sum("molecules"))} published models with ${many(sum("beads"))} beads.`}>
      <ul className={cx(LIST, "divide-y divide-line")}>
        {data.map((d) => (
          <li key={d.name} className="gap-x-8 py-2.5 lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
            <div>
              <a href={d.url} target="_blank" rel="noreferrer" className={LINK}>{shortName(d.name)}</a>
              <span className="block">{d.holds}</span>
            </div>
            <p className="leading-[1.5] text-muted max-lg:mt-1">
              <span className="text-ink">{capital(d.state)}.</span> {d.use}
              {d.cite ? ` ${d.cite}.` : ""} Licence: {d.licence}
              {d.commit ? `, commit ${d.commit}` : ""}.
            </p>
          </li>
        ))}
      </ul>
    </Numbered>
  );
}

/** What ships, model by model: what it decides, what it is, what it learned from and how it was tested. */
function Shipped() {
  return (
    <ul className={TERMS}>
      {ACCOUNT.models.map((m) => (
        <li key={m.file} className="gap-x-8 py-3 lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
          <div>
            <h3 className="text-[17px] font-semibold">{m.name}</h3>
            <p>{m.decides}</p>
            <p className="nums text-muted">{m.file.replace("src/data/", "")}, {m.kB} kB</p>
          </div>
          <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1 max-lg:mt-2">
            {([["What it is", m.kind], ["Trained on", m.trainedOn], ["Tested", m.tested], ["Made by", m.script]] as [string, ReactNode][]).map(([what, says]) => (
              <div key={what} className="contents">
                <dt className="text-muted">{what}</dt>
                <dd>{says}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

export function Models() {
  const { mapping, comparison, checks, asked } = ACCOUNT;
  const page = comparison.rows.find((r) => r.model === ANSWER);
  if (!page) throw new Error(`the comparison of models has no row "${ANSWER}"`);
  const tests = TESTS.flatMap((t) => (page[t.key] !== null && mapping[t.key] !== null ? [{ name: t.name, ours: page[t.key] as number, theirs: mapping[t.key] as number }] : []));
  const pair = "grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 lg:grid-cols-2";
  return (
    <>
      <Part id="results-beads" title="Atoms to beads">
        <div className={pair}>
          <Numbered label="Figure 1" data="validation/automartini.json" caption={CAPTIONS.agreement}>
            <AgreementPlot />
          </Numbered>
          <Numbered
            label="Figure 2"
            data="validation/"
            caption={`Barback on molecules that were kept from it, in three tests. A bead type is right when it is the published one to the letter; a mapping is right when every bead holds the published atoms. ${many(asked.random.beads)} beads and ${asked.random.mappings} mappings in the first two tests${asked.other ? `, ${asked.other.beads} and ${asked.other.mappings} in the third` : ""}.`}
          >
            <DotRows rows={tests} names={["Bead types", "Mappings of whole molecules"]} axis="Share as published (%)" />
          </Numbered>
        </div>
      </Part>

      <Part id="results-table" title="Both programs in full" fold>
        <Against />
      </Part>

      <Part id="results-back" title="Beads to atoms">
        <Numbered label="Figure 3" data="validation/backward.json" caption={CAPTIONS.back}>
          <BackPlot />
        </Numbered>
        <div className="mt-10 max-w-[60rem]">
          <BackTotals label="Table 2" />
        </div>
      </Part>

      <Part id="results-checks" title="GROMACS and experiment" fold>
        <div className={pair}>
          <Numbered label="Figure 4" data="validation/sasa.json" caption={CAPTIONS.area}>
            <AreaPlot />
          </Numbered>
          <Numbered label="Figure 5" data="validation/logp.json" caption={CAPTIONS.logp}>
            <LogpPlot />
          </Numbered>
        </div>
        {checks.bonded && (
          <p className="mt-8 max-w-[78ch] text-[17px] leading-[1.5] text-ink">
            <b className="font-semibold">Bond lengths and angles.</b> {capital(checks.bonded.molecules.join(", "))} was also simulated with all its atoms. The angles of the model as written are {checks.bonded.plain.angle.toFixed(1)}° off that run, and {checks.bonded.measured.angle.toFixed(1)}° with the terms fitted to it; the lengths are {checks.bonded.plain.length.toFixed(3)} and {checks.bonded.measured.length.toFixed(3)} nm off.
          </p>
        )}
      </Part>

      <Part id="results-runs" title="Runs in GROMACS" fold>
        <Runs />
      </Part>
      <Part id="results-kinds" title="Kinds of model tried" fold>
        <Kinds />
      </Part>
      <Part id="results-data" title="Data" fold>
        <DataSets />
        <p className="mt-6 text-[17px] text-ink">Barback also uses:</p>
        <ul className="mt-1.5 max-w-[90ch] space-y-1 text-[16px] leading-[1.5] text-muted">
          {BUILT_ON.map((l) => (
            <li key={l.name}>
              <a href={l.url} target="_blank" rel="noreferrer" className={LINK}>{l.name}</a>. {l.what}
            </li>
          ))}
        </ul>
      </Part>
      <Part id="results-models" title="Models in the page" fold>
        <p className="mb-4 max-w-[78ch] text-[17px] leading-[1.5] text-ink">They are files of the page itself and run in your browser; no server takes part.</p>
        <Shipped />
      </Part>
    </>
  );
}
