/**
 * How it works: what actually runs when a structure is dropped on the page, and how the answer has been getting
 * better from one version to the next. The steps name the file that does the work; the numbers of the steps come
 * from src/data/provenance.json and the numbers of the history from validation/history.json, which
 * scripts/history.ts reads out of the README table of each version's own commit.
 */
import history from "../../validation/history.json";
import account from "../data/provenance.json";
import { MAX_ATOMS } from "../lib/tiles";
import type { Provenance } from "../lib/provenance";
import { Section } from "./Models";
import { TestBar, TESTS } from "./Standing";
import { cx, FOCUS } from "./ui";

const ACCOUNT = account as Provenance;
const REPO = "https://github.com/strawberryHunter/barback/blob/main/";
const many = (n: number) => n.toLocaleString("en-US");

/** The tests under their short names, for the narrow table on a phone. */
const SHORT: Record<"random" | "similar" | "other", string> = { random: "Random", similar: "Similar out", other: "Never seen" };

export interface VersionRow {
  version: string;
  commit: string;
  date: string;
  changed: string;
  over: { molecules: number; beads: number } | null;
  mapping: Record<"random" | "similar" | "other", number>;
  type: Record<"random" | "similar" | "other", number>;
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
  text: string;
  /** the file in the repository that does this step */
  source: string;
}

/** The way of one molecule through the page, step by step, with the counts the shipped models really have. */
export function steps(): Step[] {
  const library = model("src/data/library.json");
  const mapnet = model("src/data/mapnet.json");
  const typenet = model("src/data/typenet.json");
  const trees = model("src/data/typetrees.json");
  const types = trees.kind.match(/(\d+) types/)?.[1];
  if (!types) throw new Error(`the trees are described as "${trees.kind}", which names no count of types`);
  return [
    {
      what: "Read the file and work out the chemistry",
      text: "PDB, GRO, ITP, XYZ, MOL, SDF and MOL2 all end up as the same thing: elements, hydrogen counts and bonds. Double bonds, charges, rings and aromaticity are worked out from that, never taken from the file, so the same molecule in two formats gives the same model.",
      source: "src/lib/perceive.ts",
    },
    {
      what: "Look for a published model",
      text: `The molecule is compared graph to graph with ${library.trainedOn}. When one matches, you get the published model itself and everything below is shown beside it as a comparison, not as the answer.`,
      source: "src/lib/library.ts",
    },
    {
      what: "Cut out every group that could be one bead",
      text: `Each connected group of at most ${MAX_ATOMS} heavy atoms is a tile: a bead that could be. A tile carries what is in it and what is around it, and two tiles may share an atom, as published models do at a ring fusion.`,
      source: "src/lib/tiles.ts",
    },
    {
      what: "Lay the tiles over the molecule in every way",
      text: "Every way to cover all the heavy atoms with tiles is a mapping, and there are tens of thousands of them for a drug-sized molecule. They are not listed one by one: the covers are the paths through a small graph of partial covers, so the best one, the sum over all of them and the probability of a single bead each come out of one pass.",
      source: "src/lib/lattice.ts",
    },
    {
      what: "Score the tiles with a graph network",
      text: `Every tile gets a score from the mapping network \u2014 a ${mapnet.kind} \u2014 and the cover with the highest sum wins; the share of the whole sum that it holds is the probability the page shows. It learned from ${mapnet.trainedOn}, and it learned whole mappings rather than one bead at a time, so the beads it likes have to fit together.`,
      source: "src/lib/mapnet.ts",
    },
    {
      what: "Name each bead",
      text: `The type is the mean of two answers over ${types} Martini 3 types: a ${typenet.kind.replace(/, \d+ types$/, "")} and ${trees.kind.replace(/, \d+ types$/, "")}. The published beads that look most like yours vote as well, but their votes are shown as evidence and are not part of the answer.`,
      source: "src/lib/automap.ts",
    },
    {
      what: "Fill in what a run needs",
      text: "Bonds, angles, exclusions, charges and virtual sites for rings are written out; with an atomistic trajectory the bond lengths and angles are measured over the frames instead of taken from the published medians. Out come .itp, .gro, .ndx, a martinize2 .map, a GROMACS folder that runs, a PDF and a short film.",
      source: "src/lib/writers.ts",
    },
    {
      what: "And the way back",
      text: "Beads to atoms is not learned: atoms are placed inside their bead and pulled into shape, then checked for bead offset, bond lengths, handedness, rigid torsions, rings threaded by a bond and atoms too close together. A ring caught threaded is built again from another start.",
      source: "src/lib/backmap/job.ts",
    },
  ];
}

const STEPS = steps();

/** What the three tests said about the mappings at each version, and what each version changed. */
function History() {
  const last = VERSIONS[VERSIONS.length - 1];
  const first = VERSIONS[0];
  const grew = first.over && last.over && (first.over.molecules !== last.over.molecules || first.over.beads !== last.over.beads);
  return (
    <div className="p-3 sm:p-5">
      <p className="max-w-[80ch] text-[16px] leading-relaxed text-muted">
        Every bar is the share of molecules whose mapping came out exactly as published, with the molecules of that test hidden from the models. Longer is better, and the three tests get harder from left to right: a random tenth left out, then whole families of similar molecules left out, then a library from other people that Barback has never learned from.
      </p>
      <div className="mt-4 grid gap-5 sm:grid-cols-3 sm:gap-6">
        {TESTS.map((t) => (
          <div key={t.key}>
            <h3 className="text-[16px] font-semibold text-ink">{t.name}</h3>
            <div className="mt-1.5 space-y-1.5">
              {VERSIONS.map((v) => (
                <TestBar key={v.version} name={v.version} value={v.mapping[t.key]} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <h3 className="mt-6 text-[17px] font-semibold text-ink">Bead types over the same versions</h3>
      <p className="mt-1 max-w-[80ch] text-[16px] leading-relaxed text-muted">
        The share of beads whose type came out exactly as published, when the bead's own atoms are given. These numbers move little, because naming a bead was already the easier half.
      </p>
      <div className="mt-2.5">
        <table className="w-full border-collapse text-[16px]">
          <thead>
            <tr className="border-b border-line text-left align-bottom">
              <th scope="col" className="py-1.5 pr-3 font-semibold text-ink">Version</th>
              {TESTS.map((t) => (
                <th key={t.key} scope="col" className="py-1.5 pr-3 font-semibold text-ink">
                  <span className="sm:hidden">{SHORT[t.key]}</span>
                  <span className="max-sm:hidden">{t.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {VERSIONS.map((v) => (
              <tr key={v.version} className="border-b border-line last:border-0">
                <th scope="row" className="py-1.5 pr-3 text-left font-medium text-ink">{v.version}</th>
                {TESTS.map((t) => (
                  <td key={t.key} className="nums py-1.5 pr-3 font-mono text-muted">{v.type[t.key].toFixed(1)}&nbsp;%</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {grew && first.over && last.over && (
        <p className="mt-3 max-w-[80ch] text-[16px] leading-relaxed text-muted">
          One warning about the first row: {first.version} was measured over {many(first.over.molecules)} molecules and {many(first.over.beads)} beads, and from {VERSIONS[1].version} the library holds {many(last.over.molecules)} molecules and {many(last.over.beads)} beads. The rows are each version's own measurement, not a rerun of the old models on today's library.
        </p>
      )}

      <h3 className="mt-6 text-[17px] font-semibold text-ink">What each version changed</h3>
      <ol className="mt-2 divide-y divide-line border-t border-line">
        {VERSIONS.map((v, i) => {
          const before = VERSIONS[i - 1];
          return (
            <li key={v.version} className="py-2.5 text-[16px] leading-relaxed sm:grid sm:grid-cols-[9rem_1fr] sm:gap-x-5">
              <div>
                <span className="font-semibold text-ink">{v.version}</span> <span className="nums text-muted">{v.date}</span>
              </div>
              <div className="max-w-[75ch] text-muted">
                <p>{v.changed}</p>
                {before && (
                  <p className="mt-1">
                    Mappings found:{" "}
                    {TESTS.map((t, k) => (
                      <span key={t.key}>
                        {k > 0 && ", "}
                        <span className="nums font-mono">{before.mapping[t.key].toFixed(1)}</span> →{" "}
                        <span className="nums font-mono font-semibold text-ink">{v.mapping[t.key].toFixed(1)} %</span> ({t.name.toLowerCase()})
                      </span>
                    ))}
                    .
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 max-w-[80ch] text-[16px] leading-relaxed text-muted">
        The numbers of this page are not written by hand:{" "}
        <a className={cx("nums font-mono text-accent underline underline-offset-2", FOCUS)} href={`${REPO}scripts/history.ts`} target="_blank" rel="noreferrer">
          scripts/history.ts
        </a>{" "}
        reads them out of the table in the README of each version's own commit, and a test fails when the last row and the benchmark files disagree.
      </p>
    </div>
  );
}

/** The page: the way a molecule goes through the engine, and the history of the three tests. */
export function Engine() {
  return (
    <div className="space-y-6 sm:space-y-8">
      <Section title="What runs when you drop a file" note="Eight steps, and the file that does each of them.">
        <ol className="divide-y divide-line">
          {STEPS.map((s, i) => (
            <li key={s.what} className="px-3 py-2.5 sm:grid sm:grid-cols-[2rem_1fr] sm:gap-x-3 sm:px-5">
              <span aria-hidden="true" className="nums font-mono text-[16px] text-muted">{i + 1}</span>
              <div className="max-w-[80ch]">
                <h3 className="text-[16px] font-semibold text-ink">{s.what}</h3>
                <p className="mt-0.5 text-[16px] leading-relaxed text-muted">{s.text}</p>
                <a className={cx("nums mt-0.5 inline-block font-mono text-[16px] text-accent underline underline-offset-2", FOCUS)} href={`${REPO}${s.source}`} target="_blank" rel="noreferrer">
                  {s.source}
                </a>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="How the answer has been getting better" note="Every released version, measured the same way.">
        <History />
      </Section>
    </div>
  );
}
