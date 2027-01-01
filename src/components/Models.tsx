/**
 * Which data Barback learned from, which trained models run in this page and how each one tests. Everything shown
 * is read from src/data/provenance.json, which scripts/provenance.ts writes from the shipped files themselves.
 */
import account from "../data/provenance.json";
import type { ComparisonRow, DataState, Provenance, Unlike } from "../lib/provenance";
import { cx, Pill, PhoneFold } from "./ui";

const ACCOUNT = account as Provenance;

const TONE: Record<DataState, "accent" | "warn" | "plain"> = { "in the models": "accent", "helped in training": "accent", "test only": "warn", "held, not used yet": "plain" };
const STATE: Record<DataState, string> = { "in the models": "In the models", "helped in training": "Helped in training", "test only": "Test only", "held, not used yet": "Held, not used yet" };

type Test = "random" | "similar" | "other";
const TESTS: { key: Test; title: string }[] = [
  { key: "random", title: "Random folds" },
  { key: "similar", title: "Similar left out" },
  { key: "other", title: "Other data set" },
];

/** The models with the highest number in one test; more than one when they tie. */
export function leaders(rows: ComparisonRow[], test: Test): string[] {
  const values = rows.map((r) => r[test]).filter((v): v is number => v !== null);
  if (values.length === 0) return [];
  const best = Math.max(...values);
  return rows.filter((r) => r[test] === best).map((r) => r.model);
}

/** A part of the full account. On a phone its title is the button that opens it. */
export function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-xl border border-line">
      <header className="flex flex-wrap items-baseline gap-x-3 border-b border-line bg-side px-3 py-2 max-sm:hidden">
        <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
        {note && <p className="text-[16px] text-muted">{note}</p>}
      </header>
      <PhoneFold label={title} className="max-sm:[&>button]:px-3">
        {note && <p className="border-t border-line px-3 pt-2.5 text-[16px] leading-snug text-muted sm:hidden">{note}</p>}
        {children}
      </PhoneFold>
    </section>
  );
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
    <ul className="divide-y divide-line sm:hidden">
      {rows.map((r) => (
        <li key={r.title} className="px-3 py-2 text-[16px] leading-snug">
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

/** The benchmark against the tool that exists, in full: the library Barback never saw, then its own library with each molecule left out. */
function Against() {
  const { against } = ACCOUNT;
  const { unseen } = against;
  const sets = [
    { title: `The ${against.answered.molecules} molecules ${against.tool} gave a model for`, set: against.answered },
    { title: `All ${against.all.molecules} molecules of at most 25 heavy atoms`, set: against.all },
  ];
  const never = unseen
    ? [
        { title: `The ${unseen.answered.molecules} molecules ${against.tool} gave a model for`, set: unseen.answered },
        { title: `All ${unseen.all.molecules} molecules of at most 25 heavy atoms`, set: unseen.all },
      ]
    : [];
  const cell = "px-3 py-1.5 text-right tabular-nums";
  const head = "px-3 py-2 text-right font-normal";
  const group = (title: string, span: number) => (
    <tr>
      <th scope="colgroup" colSpan={span} className="bg-side px-3 py-1.5 text-left text-[16px] font-semibold text-ink">
        {title}
      </th>
    </tr>
  );
  const phone = "px-3 pt-2.5 text-[16px] font-semibold text-ink sm:hidden";
  const part = "border-y border-line bg-side px-3 py-1.5 text-[16px] font-semibold leading-snug text-ink sm:hidden";
  return (
    <Section title={`Benchmark against ${against.tool}`} note="Share that comes out as in the published Martini 3 model.">
      {unseen && <h3 className={cx(phone, "pb-2.5")}>On a library Barback never saw (M3-Bible)</h3>}
      {never.map(({ title, set }) => (
        <div key={title} className="sm:hidden">
          <h4 className={part}>{title}</h4>
          <MeasureRows rows={set.rows.map((r) => ({ title: r.measure, values: [{ name: "Barback", value: r.ours, strong: true }, { name: against.tool, value: r.theirs }] }))} />
        </div>
      ))}
      <h3 className={cx(phone, "border-t border-line pb-2.5")}>On Barback's own library, each molecule left out first</h3>
      {sets.map(({ title, set }) => (
        <div key={title} className="sm:hidden">
          <h4 className={part}>{title}</h4>
          <MeasureRows
            rows={set.rows.map((r) => ({
              title: r.measure,
              values: [
                { name: "Barback, random folds", value: r.random, strong: true },
                { name: "Barback, similar left out", value: r.similar },
                { name: against.tool, value: r.theirs },
              ],
            }))}
          />
        </div>
      ))}
      {unseen && (
        <div className="overflow-x-auto border-b border-line max-sm:hidden">
          <table className="w-full min-w-[30rem] text-[16px]">
            <caption className="px-3 pt-2.5 text-left text-[17px] font-semibold text-ink">On a library Barback never saw (M3-Bible)</caption>
            <thead>
              <tr className="border-b border-line text-left text-[16px] text-muted">
                <th scope="col" className="px-3 py-2 font-normal">
                  What is counted
                </th>
                <th scope="col" className={head}>
                  {against.tool}
                </th>
                <th scope="col" className={head}>
                  Barback
                </th>
              </tr>
            </thead>
            {never.map(({ title, set }) => (
              <tbody key={title} className="divide-y divide-line border-b border-line last:border-b-0">
                {group(title, 3)}
                {set.rows.map((r) => (
                  <tr key={r.measure}>
                    <th scope="row" className="px-3 py-1.5 text-left font-normal text-ink">
                      {r.measure}
                    </th>
                    <td className={`${cell} text-muted`}>{r.theirs.toFixed(1)} %</td>
                    <td className={`${cell} font-semibold text-ink`}>{r.ours.toFixed(1)} %</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <div className="overflow-x-auto max-sm:hidden">
        <table className="w-full min-w-[34rem] text-[16px]">
          <caption className="px-3 pt-2.5 text-left text-[17px] font-semibold text-ink">On Barback's own library, each molecule left out first</caption>
          <thead>
            <tr className="border-b border-line text-left text-[16px] text-muted">
              <th scope="col" className="px-3 py-2 font-normal">
                What is counted
              </th>
              <th scope="col" className={head}>
                {against.tool}
              </th>
              <th scope="col" className={head}>
                Barback, random folds
              </th>
              <th scope="col" className={head}>
                Barback, similar left out
              </th>
            </tr>
          </thead>
          {sets.map(({ title, set }) => (
            <tbody key={title} className="divide-y divide-line border-b border-line">
              {group(title, 4)}
              {set.rows.map((r) => (
                <tr key={r.measure}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal text-ink">
                    {r.measure}
                  </th>
                  <td className={`${cell} text-muted`}>{r.theirs.toFixed(1)} %</td>
                  <td className={`${cell} font-semibold text-ink`}>{r.random.toFixed(1)} %</td>
                  <td className={`${cell} text-ink`}>{r.similar.toFixed(1)} %</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <div className="space-y-1.5 px-3 py-2.5 text-[16px] leading-relaxed text-muted max-sm:border-t max-sm:border-line">
        {unseen && (
          <p>
            The library Barback never saw is M3-Bible: its molecules are in none of Barback's models, and nothing of it is in this page. {against.tool} gave no model for{" "}
            {unseen.all.molecules - unseen.answered.molecules} of its {unseen.all.molecules} molecules of at most 25 heavy atoms; in the second set those count as nothing found.
          </p>
        )}
        <p>
          On its own library, Barback had each molecule taken out of everything it learned from first: a tenth of the library at a time (random folds), or whole groups of similar molecules together
          (similar left out). {against.tool} gave no model for {against.all.molecules - against.answered.molecules} of the molecules of at most 25 heavy atoms, the size it is made for.
        </p>
        <p>
          What is counted is agreement with the published models. Barback learned from published models and {against.tool} works from rules, so the numbers show how well each reproduces them, not how well
          a model simulates.
        </p>
      </div>
    </Section>
  );
}

export function Models() {
  const { models, data, comparison } = ACCOUNT;
  const tests = TESTS.filter((t) => t.key !== "other" || comparison.otherBeads !== null);
  const best = new Map(tests.map((t) => [t.key, leaders(comparison.rows, t.key)]));

  return (
    <div className="space-y-2.5 sm:space-y-4">
      <Against />

      <Section title="Trained models that run in this page" note="They are files of the page itself and run in your browser; no server takes part.">
        <ul className="divide-y divide-line max-sm:mt-2.5 max-sm:border-t max-sm:border-line">
          {models.map((m) => (
            <li key={m.file} className="px-3 py-3">
              <div className="items-baseline gap-x-3 sm:flex sm:flex-wrap">
                <h3 className="text-[17px] font-semibold text-ink">{m.name}</h3>
                <p className="min-w-0 flex-1 text-[16px] text-ink">{m.decides}</p>
                <span className="whitespace-nowrap text-[16px] tabular-nums text-muted">
                  {m.file.replace("src/data/", "")}, {m.kB} kB
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[16px]">
                <dt className="text-muted">What it is</dt>
                <dd className="text-ink">{m.kind}</dd>
                <dt className="text-muted">Trained on</dt>
                <dd className="text-ink">{m.trainedOn}</dd>
                <dt className="text-muted">Tested</dt>
                <dd className="text-ink">{m.tested}</dd>
                <dt className="text-muted">Made by</dt>
                <dd className="text-muted">{m.script}</dd>
              </dl>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Data" note='The sets marked "In the models" gave the published mappings and bead types. The one marked "Helped in training" gave a second target.'>
        <ul className="divide-y divide-line max-sm:mt-2.5 max-sm:border-t max-sm:border-line">
          {data.map((d) => (
            <li key={d.name} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a href={d.url} target="_blank" rel="noreferrer" className="text-[17px] font-semibold text-ink underline decoration-line underline-offset-2 hover:decoration-accent">
                  {d.name}
                </a>
                <Pill tone={TONE[d.state]}>{STATE[d.state]}</Pill>
                <span className="text-[16px] text-muted">
                  Licence: {d.licence}
                  {d.commit ? `, commit ${d.commit}` : ""}
                </span>
              </div>
              <p className="mt-1 text-[16px] text-ink">{d.holds}</p>
              <p className="mt-0.5 text-[16px] leading-relaxed text-muted">
                {d.use}
                {d.cite ? ` ${d.cite}.` : ""}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Which kind of model names bead types best" note="Share of published beads that get their published type, when the atoms of the bead are given.">
        <div className="mt-2.5 border-t border-line sm:hidden">
          <MeasureRows rows={comparison.rows.map((r) => ({ title: `${r.model.charAt(0).toUpperCase() + r.model.slice(1)}${r.ships ? " (in this page)" : ""}`, values: tests.map((t) => ({ name: t.title, value: r[t.key], strong: best.get(t.key)?.includes(r.model) })) }))} />
        </div>
        <div className="overflow-x-auto max-sm:hidden">
          <table className="w-full min-w-[30rem] text-[16px]">
            <thead>
              <tr className="border-b border-line text-left text-[16px] text-muted">
                <th scope="col" className="px-3 py-2 font-normal">
                  Kind of model
                </th>
                {tests.map((t) => (
                  <th key={t.key} scope="col" className="px-3 py-2 text-right font-normal">
                    {t.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {comparison.rows.map((r) => (
                <tr key={r.model}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal text-ink">
                    <span className="mr-2">{r.model.charAt(0).toUpperCase() + r.model.slice(1)}</span>
                    {r.ships && <Pill tone="accent">in this page</Pill>}
                  </th>
                  {tests.map((t) => {
                    const value = r[t.key];
                    const top = best.get(t.key)?.includes(r.model);
                    return (
                      <td key={t.key} className={top ? "px-3 py-1.5 text-right font-semibold tabular-nums text-ink" : "px-3 py-1.5 text-right tabular-nums text-muted"}>
                        {value === null ? "not asked" : `${value.toFixed(1)} %`}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-1.5 border-t border-line px-3 py-2.5 text-[16px] leading-relaxed text-muted">
          <p>
            {tests.map((t) => `${t.title}: ${(best.get(t.key) ?? []).join(" and ")} lead${(best.get(t.key) ?? []).length === 1 ? "s" : ""}`).join(". ")}. The highest number of each test is in bold.
          </p>
          <p>
            Random folds leave a tenth of the {comparison.molecules} published molecules out at a time ({comparison.beads} beads, {comparison.types} types). Similar left out leaves whole groups of similar
            molecules out together, which is closer to a molecule nobody has modelled.
            {comparison.otherBeads !== null && ` The other data set is ${comparison.otherBeads} beads of molecules that the library does not hold (M3-Bible); the models are trained on the whole library for it.`}{" "}
            Agreeing with a published model is not the same as being physically right: the checks on a molecule's own page are for that.
          </p>
          <p className="text-ink">{unlikeWords(comparison.unlike)}</p>
        </div>
      </Section>
    </div>
  );
}
