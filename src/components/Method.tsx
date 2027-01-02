/**
 * How the numbers of the validation screen were measured, for somebody who wants to know whether to believe them:
 * the rule of every test with one real molecule, the three tests, what counts as right, the checks outside the
 * published models, and what none of it shows. Every number is read from src/data/provenance.json and
 * validation/gromacs-runs.json.
 */
import { Check, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import account from "../data/provenance.json";
import { familyColour } from "../lib/colours";
import { ANSWER, type Checks, type Example, type Provenance } from "../lib/provenance";
import { askSketches } from "../worker/client";
import type { Sketch } from "../worker/protocol";
import { DotRows, Numbered } from "./Figures";
import type { View } from "./Sidebar";
import { TESTS } from "./Standing";
import { BeadThumb } from "./Structure";
import { cx, FOCUS, FOCUS_GROUND, LINK, PageLink, Part, TERMS } from "./ui";

const ACCOUNT = account as Provenance;
const REPO = "https://github.com/strawberryHunter/barback/blob/main/";
const many = (n: number) => n.toLocaleString("en-US");

/** The three pages of the validation: what came out, how it was measured, and how the engine works. */
export function ValidationPages({ view, onView }: { view: View; onView: (view: View) => void }) {
  const pages: { view: View; label: string }[] = [
    { view: "models", label: "Results" },
    { view: "method", label: "How it was tested" },
    { view: "engine", label: "How it works" },
  ];
  return (
    <nav aria-label="Validation pages" className="-mx-4 flex overflow-x-auto px-2 no-scrollbar sm:gap-1 sm:mx-0 sm:px-0">
      {pages.map((p) => (
        <PageLink key={p.view} href={`?view=${p.view}`} aria-current={view === p.view ? "page" : undefined} onGo={() => onView(p.view)} className={cx("flex min-h-12 shrink-0 items-center rounded-t-lg px-2.5 text-[16px] sm:px-4 sm:text-[17px] font-semibold transition-colors", FOCUS_GROUND, view === p.view ? "bg-paper text-ink" : "text-cream hover:bg-cream/15")}>
          {p.label}
        </PageLink>
      ))}
    </nav>
  );
}

/** What the example shows, in words: how many beads were named as published, and what became of the others. */
export function exampleWords({ beads, sameMapping }: Example): string {
  const wrong = beads.filter((b) => b.given !== b.published);
  const atoms = sameMapping ? "The atoms were cut into the same beads as in the published model." : "The atoms were cut into other beads than in the published model; the types are those given to the published beads.";
  const types = wrong.length === 0 ? "Every type is the published one." : `${beads.length - wrong.length} of ${beads.length} types are the published ones. ${wrong.map((b) => `${b.given} in place of ${b.published}`).join(" and ")} counts as wrong, however close it is.`;
  return `${atoms} ${types}`;
}

/** One real molecule of the test, bead by bead: the published type beside the one Barback gave. */
function ExampleFigure({ dark }: { dark: boolean }) {
  const { example } = ACCOUNT;
  const [sketch, setSketch] = useState<Sketch | null>(null);
  useEffect(() => {
    let gone = false;
    askSketches([example.key])
      .then(([s]) => !gone && setSketch(s))
      .catch((error: unknown) => console.warn("the example molecule could not be drawn:", error));
    return () => {
      gone = true;
    };
  }, [example.key]);
  return (
    <Numbered label="Figure 1" caption={`One case of the test: ${example.name}, with it and every molecule like it taken away. ${exampleWords(example)}`}>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 sm:gap-x-5">
        {example.beads.map((b, k) => {
          const right = b.given === b.published;
          const ink = (type: string) => (dark ? familyColour(type).textDark : familyColour(type).text);
          return (
            <li key={k}>
              {sketch ? <BeadThumb chem={sketch.chem} flat={sketch.flat} atoms={b.atoms} type={b.published} dark={dark} width={150} height={84} bond={21} className="w-full max-w-[13rem]" /> : <div className="aspect-[150/84] w-full max-w-[13rem] bg-raised" />}
              <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 text-[16px] leading-snug">
                <dt className="text-muted">Published</dt>
                <dd className="font-mono font-semibold" style={{ color: ink(b.published) }}>{b.published}</dd>
                <dt className="text-muted">Barback</dt>
                <dd className="font-mono font-semibold" style={{ color: ink(b.given) }}>{b.given}</dd>
              </dl>
              <p className={cx("mt-1 flex items-center gap-1 text-[16px] font-medium", right ? "text-accent" : "text-warn")}>
                {right ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
                {right ? "Right" : "Wrong"}
              </p>
            </li>
          );
        })}
      </ul>
    </Numbered>
  );
}

const STEPS: { title: string; text: string }[] = [
  { title: "Take a published model away", text: "The molecule leaves everything Barback learns from. The networks and the trees are trained again without it." },
  { title: "Ask with the atoms alone", text: "Barback gets the elements, the bonds and the hydrogens of the molecule, and nothing of the model." },
  { title: "Compare with the published model", text: "Bead by bead: are the same atoms together, and is the type the same?" },
];

/** Groups of like molecules as dots, the hidden ones open: one here and there, a whole group, or a library of its own. */
const GROUPS = [5, 4, 6, 3, 5, 4];
function HiddenFigure({ kind }: { kind: (typeof TESTS)[number]["key"] }) {
  let n = 0;
  return (
    <svg viewBox="0 0 264 64" className="block w-full max-w-[20rem]" aria-hidden="true">
      {GROUPS.map((size, g) =>
        Array.from({ length: size }, (_, i) => {
          const away = kind === "random" ? n % 9 === 4 : kind === "similar" ? g === 2 : g === GROUPS.length - 1;
          n++;
          const x = 14 + g * 42 + (i % 2) * 14 + (kind === "other" && g === GROUPS.length - 1 ? 8 : 0);
          return <circle key={`${g}-${i}`} cx={x} cy={14 + Math.floor(i / 2) * 16} r={5} className={away ? "fill-paper stroke-accent" : "fill-muted/50 stroke-none"} strokeWidth={2} />;
        }),
      )}
      {kind === "other" && <line x1={217} x2={217} y1={4} y2={60} className="stroke-line" strokeWidth={1.5} />}
    </svg>
  );
}

const PARTS = [
  { name: "Training", share: 60, text: "The network learns from these.", fill: "bg-accent" },
  { name: "Validation", share: 20, text: "The settings that do best here are kept.", fill: "bg-accent/45" },
  { name: "Test", share: 20, text: "Looked at once, after the choice.", fill: "bg-muted/35" },
];

/** The molecules as one bar in three parts, each with what it is for; the parts change places until all were tested. */
function SplitFigure() {
  return (
    <Numbered label="Figure 4" caption="How the molecules are split. The parts change places until every molecule was a test molecule once.">
      <div className="flex h-4 gap-0.5" aria-hidden="true">
        {PARTS.map((p) => (
          <div key={p.name} className={p.fill} style={{ width: `${p.share}%` }} />
        ))}
      </div>
      <dl className="mt-3 grid gap-2 text-[16px] leading-relaxed sm:grid-cols-3 sm:gap-6">
        {PARTS.map((p) => (
          <div key={p.name}>
            <dt className="flex items-center gap-2 font-semibold text-ink">
              <span className={cx("inline-block size-3.5 shrink-0", p.fill)} aria-hidden="true" />
              {p.name}, {p.share} %
            </dt>
            <dd className="text-muted">{p.text}</dd>
          </div>
        ))}
      </dl>
    </Numbered>
  );
}

const HIDES: Record<(typeof TESTS)[number]["key"], { hides: string; tells: string }> = {
  random: { hides: "A random tenth of the published models at a time, until each was hidden once.", tells: "How well it does on a molecule that has relatives among the published ones." },
  similar: { hides: "Whole groups of similar molecules together, with all charge states and stereoisomers of a molecule.", tells: "How well it does on a family that nobody has modelled." },
  other: { hides: "Nothing needs hiding: M3-Bible is another library, and the molecules it shares with Barback's are left out.", tells: "How well it does on the choices of other people. Nothing of that library is in the page." },
};

/** The checks that do not compare with published models: what was compared with what, how, and what came out. */
export function outside(checks: Checks, runs: typeof gromacsRuns): { what: string; against: string; how: string; result: string }[] {
  const ended = runs.runs.filter((r) => r.mdFinished).length;
  const warned = runs.runs.reduce((t, r) => t + r.lincsWarnings, 0);
  return [
    { what: "Surface area", against: "gmx sasa", how: `The same atoms of ${checks.sasa.molecules} molecules given to both.`, result: `${checks.sasa.median.toFixed(2)} % apart in the median, ${checks.sasa.largest.toFixed(2)} % at most` },
    {
      what: "Beads back to atoms",
      against: "the atoms the beads were made of",
      how: `${checks.back.molecules} molecules in several shapes turned into beads, then back to atoms from another shape.`,
      result: `${checks.back.flipped} of ${checks.back.centres} stereocentres flipped, ${checks.back.turned} of ${checks.back.doubles} double bonds and amides turned, ${checks.back.threaded} bonds through a ring`,
    },
    { what: "log P", against: "measured values", how: `Read off the bead types of ${checks.logp.molecules} metabolites, without a simulation.`, result: `${checks.logp.estimate.toFixed(1)} log units off (root mean square); the published simulations are ${checks.logp.simulations.toFixed(1)} off. A rough guide, no more` },
    { what: "Does the model run?", against: `GROMACS ${runs.gmxVersion.split("-")[0]}`, how: `The run folder of ${runs.runs.length} molecules as Barback writes it: energy minimisation, then ${runs.mdPs} ps at ${runs.dtFs} fs.`, result: `${ended} of ${runs.runs.length} ran to the end with ${warned} LINCS warnings` },
    ...(checks.bonded
      ? [
          {
            what: "Bond lengths and angles",
            against: "an atomistic run",
            how: `${checks.bonded.molecules.join(", ").replace(/^./, (c) => c.toUpperCase())} simulated with all its atoms and as beads.`,
            result: `Angles ${checks.bonded.plain.angle.toFixed(1)}° off as written, ${checks.bonded.measured.angle.toFixed(1)}° with the terms fitted to that same run`,
          },
        ]
      : []),
  ];
}

const FILES: { what: string; path: string }[] = [
  { what: "Every molecule of the three tests, right or wrong", path: "validation/" },
  { what: "The tests", path: "scripts/benchmark.ts" },
  { what: "How molecules are grouped and left out", path: "scripts/cv.ts" },
  { what: "The same count for the other tool", path: "scripts/compare_automartini.ts" },
  { what: "The commands to repeat it", path: "README.md#build-it-yourself" },
];

function Terms({ rows }: { rows: { name: string; text: ReactNode }[] }) {
  return (
    <dl className={TERMS}>
      {rows.map((r) => (
        <div key={r.name} className="py-2.5 leading-[1.5] sm:grid sm:grid-cols-[14rem_1fr] sm:gap-x-8">
          <dt className="font-semibold text-ink">{r.name}</dt>
          <dd className="max-w-[72ch] text-muted">{r.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Method({ dark }: { dark: boolean }) {
  const { asked, comparison, mapping, split, made, against, checks } = ACCOUNT;
  const page = comparison.rows.find((r) => r.model === ANSWER);
  if (!page) throw new Error(`the comparison of models has no row "${ANSWER}"`);
  const tests = TESTS.flatMap((t) => {
    const [of, unlike, types, cut] = [asked[t.key], comparison.unlike[t.key], page[t.key], mapping[t.key]];
    return of && unlike && types !== null && cut !== null ? [{ ...t, of, unlike, types, cut }] : [];
  });
  const notMapped = asked.similar.molecules - asked.similar.mappings;
  const words = "max-w-[78ch] text-[17px] leading-[1.5] text-ink";
  const axis = "Share as published (%)";
  return (
    <>
      <Part id="method-rule" title="Hide the answer, then ask for it">
        <ol className="grid max-w-[78ch] list-decimal gap-2 pl-6 text-[17px] leading-[1.5] text-ink marker:text-muted">
          {STEPS.map((s) => (
            <li key={s.title} className="pl-1">
              <b className="font-semibold">{s.title}.</b> {s.text}
            </li>
          ))}
        </ol>
        <div className="mt-7">
          <ExampleFigure dark={dark} />
        </div>
      </Part>

      <Part id="method-tests" title="Three tests">
        <Numbered label="Figure 2" caption="What is hidden in each test. A dot is a published model, with like ones side by side; the open ones are hidden.">
          <ul className="grid gap-x-10 gap-y-7 lg:grid-cols-3">
            {tests.map((t, k) => (
              <li key={t.key} className="text-[16px] leading-[1.5]">
                <h3 className="font-semibold text-ink">
                  ({"abc"[k]}) {t.name}
                </h3>
                <div className="my-2.5">
                  <HiddenFigure kind={t.key} />
                </div>
                <p className="text-ink">{HIDES[t.key].hides}</p>
                <p className="mt-1 text-muted">
                  {HIDES[t.key].tells} {many(t.of.beads)} beads of {many(t.of.molecules)} molecules.
                </p>
              </li>
            ))}
          </ul>
        </Numbered>
        <Numbered className="mt-10 max-w-[56rem]" label="Figure 3" data="validation/" caption="What came out of the three tests.">
          <DotRows rows={tests.map((t) => ({ name: t.name, ours: t.types, theirs: t.cut }))} names={["Bead types", "Mappings of whole molecules"]} axis={axis} />
        </Numbered>
      </Part>

      <Part id="method-split" title="Training, validation and test" fold>
        <p className={words}>
          Trying many settings and keeping the best one flatters the result. So the network that makes the mappings was also put through a stricter test on {split.similar.molecules} molecules, split in three: the validation molecules decide the settings, and the test molecules are looked at once. In this version the settings to decide were whether to learn from the made-up molecules below. The simpler scoring of version 0.9 went through the same split.
        </p>
        <div className="mt-7 max-w-[60rem]">
          <SplitFigure />
        </div>
        <Numbered className="mt-10 max-w-[56rem]" label="Figure 5" caption={`Test molecules that got the published mapping, of ${split.similar.molecules}, from the network in use and from the scoring of version 0.9.`}>
          <DotRows rows={(["random", "similar"] as const).map((kind) => ({ name: kind === "random" ? "Molecules split at random" : "Similar molecules never split", ours: split[kind].network, theirs: split[kind].weights }))} names={["Network", "Version 0.9"]} axis={axis} />
        </Numbered>
      </Part>

      <Part id="method-right" title="What counts as right" fold>
        <Terms
          rows={[
            { name: "Mapping", text: "Right only when every bead of the molecule holds the same atoms as in the published model. Beads that the symmetry of the molecule exchanges are equal. One atom in another bead, and the whole molecule counts as wrong." },
            { name: "Bead type", text: "Right only when it is the published type to the letter: size, family, level and labels. The published atoms of the bead are given, so a wrong mapping does not count twice." },
            { name: "Atoms and type", text: "The strictest count: Barback made the bead itself, with the published atoms and the published type. Each published bead is paired with one bead at most." },
          ]}
        />
      </Part>

      <Part id="method-hard" title="Easy and hard beads" fold>
        <p className={words}>
          The same piece of ribose occurs in dozens of metabolites, and naming it once more is no feat. So the beads that have no equal among those learned from, the same atoms in the same surroundings, are also counted alone.
        </p>
        <Numbered
          className="mt-7 max-w-[56rem]"
          label="Figure 6"
          caption={`Bead types as published, for all beads and for those without an equal: ${tests.map((t) => `${many(t.unlike.beads)} of ${many(t.of.beads)}`).join(", ").replace(/, ([^,]*)$/, " and $1")} beads in the three tests.`}
        >
          <DotRows rows={tests.map((t) => ({ name: t.name, ours: t.types, theirs: t.unlike.right }))} names={["All beads", "Beads without an equal"]} axis={axis} />
        </Numbered>
      </Part>

      {made && (
        <Part id="method-made" title="Molecules nobody has modelled" fold>
          <p className={cx(words, "mb-5")}>
            {many(made.molecules)} molecules were built from the published ones by joining two of them, swapping a common group, or turning a ring carbon into nitrogen. None of them has a published mapping, so they cannot say what is right. What they can say is what must not change: where the change is at least two bonds away, the beads of the parent molecule should survive. The network is trained to keep those {made.held ? many(made.held.beads) : "held"} beads and is left free everywhere else. Each one was then run through the finished engine as a reader would.
          </p>
          <Terms
            rows={[
              { name: "Built and run", text: `${many(made.molecules)} molecules, ${many(made.beads)} beads, 4 to 36 heavy atoms. ${made.held ? `${many(made.held.molecules)} of them keep ${many(made.held.beads)} beads of a published parent.` : ""}` },
              { name: "Beads the model is sure of", text: `${made.sure} % get more than half the probability. A low probability is not a mistake; it says the engine found a close second mapping.` },
              { name: "Files written", text: `${made.files.written} of ${made.files.tried} molecules were taken all the way to a GROMACS folder, to see that the engine writes files for molecules it has never met.` },
              {
                name: "Molecules in trouble",
                text: (
                  <>
                    {made.trouble} of {many(made.molecules)} failed a check: an atom in no bead, a bead too large, an unknown type, a file that could not be written, or an answer that changes when the atoms are given in the reverse order. Every one of them, and what went wrong, is named in{" "}
                    <a className={cx("text-accent underline underline-offset-2", FOCUS)} href={`${REPO}validation/made.json`} target="_blank" rel="noreferrer">
                      validation/made.json
                    </a>
                    .
                  </>
                ),
              },
            ]}
          />
        </Part>
      )}

      <Part id="method-against" title={`The same test for ${against.tool}`} fold>
        <Terms
          rows={[
            { name: "Same molecules", text: `Both were asked for the same molecules of at most 25 heavy atoms, the size ${against.tool} is made for.` },
            { name: "Same count", text: "The files it writes are scored by the same code as Barback's answers." },
            { name: "No model", text: `Where ${against.tool} gave none (${against.all.molecules - against.answered.molecules} of ${against.all.molecules} molecules of Barback's library), the results are shown both ways: without those molecules, and with them as nothing found.` },
            { name: "Not the same start", text: `Barback learned from published models and ${against.tool} works from rules. The count shows who reproduces published models more often, not whose model simulates better.` },
          ]}
        />
      </Part>

      <Part id="method-outside" title="Checks without a published model" fold>
        <ul className={TERMS}>
          {outside(checks, gromacsRuns).map((c) => (
            <li key={c.what} className="py-2.5 leading-[1.5] sm:grid sm:grid-cols-[14rem_1fr_1fr] sm:gap-x-8">
              <h3 className="font-semibold">
                {c.what}
                <span className="block font-normal text-muted">against {c.against}</span>
              </h3>
              <p className="text-muted">{c.how}</p>
              <p>{c.result}.</p>
            </li>
          ))}
        </ul>
      </Part>

      <Part id="method-limits" title="What these tests do not show">
        <ul className="max-w-[78ch] list-disc space-y-1.5 pl-5 text-[17px] leading-[1.5] text-ink marker:text-muted">
          <li>That a model is physically right. Agreement with a published model is agreement with the people who made it; for your molecule, compare with an atomistic run or an experiment.</li>
          <li>That a mapping is good for steroids and peptides. The {notMapped} models of those are learned for their bead types only, and are not in the mapping numbers.</li>
          <li>Small differences. On the library never seen, one molecule is {(100 / (asked.other ?? asked.similar).mappings).toFixed(1)} % of the mappings, and a few points either way are chance.</li>
          <li>A wholly untouched last test. M3-Bible was not looked at while the mapping network was built, but earlier versions were compared on it, and once a mapping trained on more data was dropped because it did worse there.</li>
          {checks.bonded && <li>Bond lengths and angles in general: {checks.bonded.molecules.length === 1 ? "one molecule was" : `${checks.bonded.molecules.length} molecules were`} checked against an atomistic run.</li>}
        </ul>
      </Part>

      <Part id="method-files" title="Files" fold>
        <ul className={TERMS}>
          {FILES.map((f) => (
            <li key={f.path} className="py-2 leading-[1.5] sm:grid sm:grid-cols-[24rem_1fr] sm:gap-x-8">
              <span>{f.what}</span>{" "}
              <a href={`${REPO}${f.path}`} target="_blank" rel="noreferrer" className={cx(LINK, "break-words font-mono")}>
                {f.path.replace(/#.*/, "")}
              </a>
            </li>
          ))}
        </ul>
      </Part>
    </>
  );
}
