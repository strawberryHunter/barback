/** The first screen: the input beside a worked example, then how well it does as numbered figures and tables, its limits and its sources. */
import type { ReactNode } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import mapped from "../data/provenance.json";
import { BIBTEX, CITE, REFERENCES, RELEASE } from "../lib/citation";
import { EXAMPLES } from "../lib/menu";
import { AgreementPlot, AreaPlot, BackPlot, CAPTIONS, LogpPlot, Numbered } from "./Figures";
import { Hero } from "./Hero";
import { OnWater, plateOf, Portrait } from "./Plate";
import { Showcase } from "./Showcase";
import { Features } from "./Standing";
import { cx, LINK, PageLink, Part, PhoneFold, TABLE, useCopy } from "./ui";

const PLATES = new Map(EXAMPLES.map((e) => [e.name, plateOf(e.file)]));
const missing = (name: string): never => {
  throw new Error(`${name} was run in GROMACS and is not among the examples`);
};

export function Landing({
  onOpenFiles,
  onExample,
  onLookup,
  seed,
  onBack,
  onModels,
  onBrowse,
  modelCount,
  busy,
  isHeld,
  error,
}: {
  onOpenFiles: () => void;
  onExample: (file: string) => void;
  onLookup: (query: string) => void;
  seed: { text: string; n: number } | null;
  onBack: () => void;
  onModels: () => void;
  onBrowse: () => void;
  modelCount: number;
  busy: boolean;
  isHeld: boolean;
  error: string | null;
}) {
  const gmxVersion = gromacsRuns.gmxVersion.split("-")[0];

  const [copied, copy] = useCopy();
  const facts: [string, ReactNode][] = [
    ["Version", <span className="nums">{RELEASE.version} ({RELEASE.date})</span>],
    ["Force field", "Martini 3.0.0"],
    ["Library", <button type="button" onClick={onBrowse} className={LINK}>{modelCount ? `${modelCount} ` : ""}published models</button>],
    ["Output", "ITP, GRO, NDX, MAP, GROMACS run folder"],
    ["Licence", <>MIT, <a href="https://github.com/strawberryHunter/barback" target="_blank" rel="noreferrer" className={LINK}>source code</a></>],
  ];

  return (
    <div className="w-full bg-paper">
      <Hero onOpenFiles={onOpenFiles} onExample={onExample} onLookup={onLookup} onBack={onBack} seed={seed} busy={busy} isHeld={isHeld} error={error} />
      <div className="mx-auto page-width px-4 sm:px-5">
        <section aria-label="About Barback" className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-6 py-9 sm:py-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5.5fr)]">
          <p className="max-w-[46ch] text-[22px] leading-[1.42] text-ink sm:text-[24px]">
            Barback maps a molecule onto Martini 3 beads, assigns the bead types and writes the GROMACS files. It also rebuilds atoms from a coarse-grained system. It runs in the browser: files are not uploaded.
          </p>
          <dl className="border-t border-line text-[17px] leading-snug">
            {facts.map(([name, value]) => (
              <div key={name} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 border-b border-line py-2">
                <dt className="text-muted">{name}</dt>
                <dd className="text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <Part
          id="validation-heading"
          title="Validation"
          aside={
            <PageLink href="?view=models" onGo={onModels} className={cx(LINK, "inline-flex min-h-11 items-center text-[17px] xl:mt-1.5 xl:min-h-0")}>
              All tests and methods
            </PageLink>
          }
        >
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 lg:grid-cols-2">
            <Numbered
              label="Figure 1"
              data="validation/automartini.json"
              caption={CAPTIONS.agreement}
            >
              <AgreementPlot />
            </Numbered>
            <Numbered
              label="Table 1"
              data="validation/gromacs-runs.json"
              caption={`Models run as written in GROMACS ${gmxVersion}: energy minimisation, then ${gromacsRuns.mdPs} ps of dynamics in water with a ${gromacsRuns.dtFs} fs time step. A LINCS warning means that a constraint could not be kept.`}
            >
              <table className={TABLE}>
                <thead>
                  <tr className="border-b border-ink align-bottom">
                    {["Molecule", "Beads", "Water beads", "LINCS warnings"].map((name, k) => (
                      <th key={name} scope="col" className={cx("py-2 font-semibold leading-snug text-ink", k > 0 && "pl-3 text-right")}>
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="nums">
                  {gromacsRuns.runs.map((run) => (
                    <tr key={run.molecule}>
                      <th scope="row" className="py-1.5 font-normal text-ink">
                        <span className="flex items-center gap-3">
                          <Portrait plate={PLATES.get(run.molecule) ?? missing(run.molecule)} as="beads" line={1.6} className="h-9 w-16 shrink-0" />
                          {run.molecule}
                        </span>
                      </th>
                      {[run.beads, run.water, run.lincsWarnings].map((n, k) => (
                        <td key={k} className="py-1.5 pl-3 text-right text-ink">{n}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Numbered>
            <Numbered
              className="lg:col-span-2"
              label="Figure 2"
              data="validation/backward.json"
              caption={CAPTIONS.back}
            >
              <BackPlot />
            </Numbered>
            <PhoneFold label="Figures 3 and 4: surface area and log P" className="lg:col-span-2" inner="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 max-sm:pt-4 lg:grid-cols-2">
            <Numbered
              label="Figure 3"
              data="validation/sasa.json"
              caption={CAPTIONS.area}
            >
              <AreaPlot />
            </Numbered>
            <Numbered
              label="Figure 4"
              data="validation/logp.json"
              caption={CAPTIONS.logp}
            >
              <LogpPlot />
            </Numbered>
            </PhoneFold>
          </div>
        </Part>
      </div>

      <OnWater as="atoms">
        <Part id="pipeline-heading" title="Output">
          <Showcase onExample={onExample} onBack={onBack} />
        </Part>
      </OnWater>

      <div className="mx-auto page-width px-4 sm:px-5 [&>section:first-child]:border-t-0">
        <Part id="programs-heading" title="Other programs">
          <PhoneFold label="Table 2: what related programs do">
          <Numbered label="Table 2" caption="Functions of related programs, read from their public versions and documentation. It says what a program does, not how well.">
            <Features />
          </Numbered>
          <p className="mt-3 max-w-[78ch] text-[16px] leading-[1.5] text-muted">
            Backward needs a map for each molecule and CG2AT2 a fragment entry for each residue. cg2all is for proteins.
          </p>
          </PhoneFold>
        </Part>

        <Part id="limits-heading" title="Limits">
          <ul className="max-w-[78ch] list-disc space-y-1.5 pl-5 text-[17px] leading-[1.5] text-ink marker:text-muted">
            <li>A predicted bead type is a proposal. Compare it with the alternatives that Barback lists, and check the model against an atomistic simulation or experiment before production runs.</li>
            <li>In {mapped.made.trouble} of {mapped.made.molecules.toLocaleString("en-US")} generated molecules, one bead type still depends on the order of the atoms in the file.</li>
            <li>Rebuilt atoms are not relaxed. Minimise them with your atomistic force field first.</li>
            <li>Polarizable water is not supported.</li>
          </ul>
        </Part>

        <Part id="cite-heading" title="Citation and references">
          <p className="max-w-[90ch] text-[17px] leading-[1.5] text-ink">{CITE}</p>
          <button type="button" onClick={() => void copy(BIBTEX)} className={cx(LINK, "mt-1 min-h-11 text-[17px] sm:min-h-8")}>
            {{ idle: "Copy BibTeX", copied: "BibTeX copied", failed: "Copying was refused" }[copied]}
          </button>
          <p className="mt-3 max-w-[78ch] text-[17px] leading-[1.5] text-ink">Please also cite the papers of the published models you use.</p>
          <PhoneFold label={`References (${REFERENCES.length})`}>
          <ol className="mt-4 list-decimal gap-x-14 space-y-2.5 pl-7 text-[16px] leading-[1.45] text-ink marker:text-muted lg:columns-2">
            {REFERENCES.map((r) => (
              <li key={r.doi} className="break-inside-avoid pl-1">
                {r.text}{" "}
                <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer" className={cx(LINK, "break-words")}>
                  doi:{r.doi}
                </a>
                <span className="text-muted">. {r.use}.</span>
              </li>
            ))}
          </ol>
          </PhoneFold>
        </Part>
      </div>
    </div>
  );
}
