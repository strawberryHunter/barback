/**
 * Which data Barback learned from, which trained models run in this page and how each one tests. Everything shown
 * is read from src/data/provenance.json, which scripts/provenance.ts writes from the shipped files themselves.
 */
import account from "../data/provenance.json";
import type { ComparisonRow, DataState, Provenance } from "../lib/provenance";
import { Pill } from "./ui";

const ACCOUNT = account as Provenance;

const TONE: Record<DataState, "accent" | "warn" | "plain"> = { "in the models": "accent", "test only": "warn", "held, not used yet": "plain" };
const STATE: Record<DataState, string> = { "in the models": "In the models", "test only": "Test only", "held, not used yet": "Held, not used yet" };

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

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <header className="flex flex-wrap items-baseline gap-x-3 border-b border-line bg-side px-3 py-2">
        <h2 className="text-[16.5px] font-semibold text-ink">{title}</h2>
        {note && <p className="text-[15.5px] text-muted">{note}</p>}
      </header>
      {children}
    </section>
  );
}

export function Models() {
  const { models, data, comparison } = ACCOUNT;
  const tests = TESTS.filter((t) => t.key !== "other" || comparison.otherBeads !== null);
  const best = new Map(tests.map((t) => [t.key, leaders(comparison.rows, t.key)]));

  return (
    <div className="space-y-4">
      <Section title="Trained models that run in this page" note="They are files of the page itself and run in your browser; no server takes part.">
        <ul className="divide-y divide-line">
          {models.map((m) => (
            <li key={m.file} className="px-3 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-[16.5px] font-semibold text-ink">{m.name}</h3>
                <p className="min-w-0 flex-1 text-[16px] text-ink">{m.decides}</p>
                <span className="whitespace-nowrap text-[15px] tabular-nums text-muted">
                  {m.file.replace("src/data/", "")}, {m.kB} kB
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-0.5 text-[15.5px]">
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

      <Section title="Data" note="Only what is marked as in the models has taught them anything.">
        <ul className="divide-y divide-line">
          {data.map((d) => (
            <li key={d.name} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a href={d.url} target="_blank" rel="noreferrer" className="text-[16.5px] font-semibold text-ink underline decoration-line underline-offset-2 hover:decoration-accent">
                  {d.name}
                </a>
                <Pill tone={TONE[d.state]}>{STATE[d.state]}</Pill>
                <span className="text-[15px] text-muted">
                  Licence: {d.licence}
                  {d.commit ? `, commit ${d.commit}` : ""}
                </span>
              </div>
              <p className="mt-1 text-[15.5px] text-ink">{d.holds}</p>
              <p className="mt-0.5 text-[15.5px] leading-relaxed text-muted">
                {d.use}
                {d.cite ? ` ${d.cite}.` : ""}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Which kind of model names bead types best" note="Share of published beads that get their published type, when the atoms of the bead are given.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-[16px]">
            <thead>
              <tr className="border-b border-line text-left text-[15.5px] text-muted">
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
        <div className="space-y-1.5 border-t border-line px-3 py-2.5 text-[15.5px] leading-relaxed text-muted">
          <p>
            {tests.map((t) => `${t.title}: ${(best.get(t.key) ?? []).join(" and ")} lead${(best.get(t.key) ?? []).length === 1 ? "s" : ""}`).join(". ")}. The highest number of each test is in bold.
          </p>
          <p>
            Random folds leave a tenth of the {comparison.molecules} published molecules out at a time ({comparison.beads} beads, {comparison.types} types). Similar left out leaves whole groups of similar
            molecules out together, which is closer to a molecule nobody has modelled.
            {comparison.otherBeads !== null && ` The other data set is ${comparison.otherBeads} beads of molecules that the library does not hold (M3-Bible); the models are trained on the whole library for it.`}{" "}
            Agreeing with a published model is not the same as being physically right: the checks on a molecule's own page are for that.
          </p>
        </div>
      </Section>
    </div>
  );
}
