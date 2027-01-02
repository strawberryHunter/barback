/** The first screen: the input beside a worked example, then how well it does as numbered figures and tables, its limits and its sources. */
import { useState, type ReactNode } from "react";
import gromacsRuns from "../../validation/gromacs-runs.json";
import mapped from "../data/provenance.json";
import { BIBTEX, CITE, REFERENCES, RELEASE } from "../lib/citation";
import { EXAMPLES } from "../lib/menu";
import { DropZone, NameBox } from "./DropZone";
import { AgreementPlot, AreaPlot, BackPlot, DATA, LogpPlot, Numbered, percentOff, rmse } from "./Figures";
import { Preview } from "./Preview";
import { Showcase } from "./Showcase";
import { Features } from "./Standing";
import { cx, FOCUS, PageLink, PhoneFold, useCopy } from "./ui";

const LINK = cx("text-accent underline decoration-1 underline-offset-2 hover:text-ink", FOCUS);
const HEADING = "font-display text-[26px] leading-tight text-ink sm:text-[28px]";

/** A section of the page: its heading stands in the margin of a wide page, its content beside it. */
export function Part({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-4 border-t border-ink py-6 sm:py-8 xl:grid-cols-[11.5rem_minmax(0,1fr)]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 xl:block">
        <h2 id={id} className={HEADING}>
          {title}
        </h2>
        {aside}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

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
  dark,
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
  dark: boolean;
}) {
  const [previewFile, setPreviewFile] = useState(EXAMPLES[0].file);
  const activePreview = EXAMPLES.find((e) => e.file === previewFile) ?? EXAMPLES[0];
  const gmxVersion = gromacsRuns.gmxVersion.split("-")[0];

  const [copied, copy] = useCopy();
  const { agreement, back, area, logp } = DATA;
  const atoms = percentOff(area.atomistic);
  const beads = percentOff(area.beads);
  const estimated = rmse(logp.map((m) => [m.measured, m.estimate]));
  const simulated = rmse(logp.map((m) => [m.measured, m.simulated]));
  const facts: [string, ReactNode][] = [
    ["Version", <span className="nums">{RELEASE.version} ({RELEASE.date})</span>],
    ["Force field", "Martini 3.0.0"],
    ["Library", <button type="button" onClick={onBrowse} className={LINK}>{modelCount ? `${modelCount} ` : ""}published models</button>],
    ["Output", "ITP, GRO, NDX, MAP, GROMACS run folder"],
    ["Licence", <>MIT, <a href="https://github.com/strawberryHunter/barback" target="_blank" rel="noreferrer" className={LINK}>source code</a></>],
  ];

  return (
    <div className="w-full bg-paper">
      <div className="mx-auto page-width px-4 sm:px-5">
        <section className="grid grid-cols-[minmax(0,1fr)] gap-6 py-6 sm:py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7.5fr)] lg:gap-14">
          <div>
            <h1 className="font-display text-[32px] leading-[1.15] text-ink sm:text-[36px]">Atomistic structures to Martini 3 models, and back</h1>
            <p className="mt-3.5 max-w-[56ch] text-[18px] leading-[1.5] text-ink">
              Barback maps a molecule onto Martini 3 beads, assigns the bead types and writes the GROMACS files. It also rebuilds atoms from a coarse-grained system. It runs in the browser: files are not uploaded.
            </p>

            <div className="mt-6 bg-side p-4 sm:p-5">
            <h2 className="mb-2.5 text-[18px] font-semibold text-ink">Atoms to beads</h2>
            <DropZone size="dock" title="Drop a structure here" hint="PDB, GRO, ITP, SDF, MOL2 or XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
            {error && (
              <p role="alert" className="mt-3 border border-warn px-3.5 py-2 text-[17px] text-warn">
                {error}
              </p>
            )}
            <div className="mt-3">
              <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
            </div>

            <h2 className="mb-1 mt-5 text-[18px] font-semibold text-ink">Beads to atoms</h2>
            <p className="text-[17px] leading-snug text-muted">
              <button type="button" onClick={onBack} className={cx(LINK, "font-medium max-sm:block max-sm:min-h-11")}>
                Open a coarse-grained system
              </button>{" "}
              with one atomistic structure of each molecule.
            </p>
            </div>

            <dl className="mt-5 border-t border-line text-[16px] leading-snug">
              {facts.map(([name, value]) => (
                <div key={name} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 border-b border-line py-1.5">
                  <dt className="text-muted">{name}</dt>
                  <dd className="text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <Numbered label="Figure 1" caption={`${activePreview.name} as Barback maps it. Small spheres are heavy atoms, translucent ones Martini 3 beads, labelled with their type.`}>
            <Preview file={activePreview.file} name={activePreview.name} busy={busy} dark={dark} onPick={setPreviewFile} onOpen={() => onExample(activePreview.file)} />
          </Numbered>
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
              label="Figure 2"
              data="validation/automartini.json"
              caption={`Agreement with published Martini 3 models that Barback never learned from. Both programs got the same ${agreement.molecules} molecules, those of ${agreement.asked} for which ${agreement.tool} gave a model. Further right is better. This is agreement with a published choice, not accuracy of a simulation.`}
            >
              <AgreementPlot />
            </Numbered>
            <Numbered
              label="Table 1"
              data="validation/gromacs-runs.json"
              caption={`Models run as written in GROMACS ${gmxVersion}: energy minimisation, then ${gromacsRuns.mdPs} ps of dynamics in water with a ${gromacsRuns.dtFs} fs time step. A LINCS warning means that a constraint could not be kept.`}
            >
              <table className="w-full border-collapse border-b border-t-2 border-b-ink border-t-ink text-left text-[16px]">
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
                      <th scope="row" className="py-1.5 font-normal text-ink">{run.molecule}</th>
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
              label="Figure 3"
              data="validation/backward.json"
              caption={`Atoms rebuilt from beads, compared with the atoms the beads were made from: ${back.rows.length} molecules, up to ${back.shapes} conformations each. Further left is better. Half of the stereocentres inverted is what chance gives. ${back.tool} ran without hand-written stereochemistry lines, and has the smaller bond errors because it ends with a force-field relaxation; Barback does not.`}
            >
              <BackPlot />
            </Numbered>
            <PhoneFold label="Figures 4 and 5: surface area and log P" className="lg:col-span-2" inner="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 max-sm:pt-4 lg:grid-cols-2">
            <Numbered
              label="Figure 4"
              data="validation/sasa.json"
              caption={`Solvent-accessible surface area of the same coordinates in Barback and in GROMACS. Median difference ${atoms.median.toFixed(2)}\u00a0% for atoms and ${beads.median.toFixed(2)}\u00a0% for beads, largest ${Math.max(atoms.most, beads.most).toFixed(2)}\u00a0%. On the dashed line both are equal.`}
            >
              <AreaPlot />
            </Numbered>
            <Numbered
              label="Figure 5"
              data="validation/logp.json"
              caption={`Octanol–water log P against experiment, ${logp.length} molecules. Root mean square error ${estimated.toFixed(1)} log units for the estimate and ${simulated.toFixed(1)} for the published simulations it was fitted on. Use the estimate for orientation only.`}
            >
              <LogpPlot />
            </Numbered>
            </PhoneFold>
          </div>
        </Part>
        <Part id="pipeline-heading" title="Output">
          <Showcase dark={dark} onExample={onExample} onBack={onBack} />
        </Part>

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
