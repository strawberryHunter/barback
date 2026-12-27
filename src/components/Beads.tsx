/** The table of beads, and for a predicted bead what the choice was based on. */
import { ChevronRight } from "lucide-react";
import type { MoleculeResult } from "../lib/analyze";
import type { ChartTheme } from "../theme";
import { familyColour } from "./Structure";
import { beadName } from "../lib/writers";
import { cx, Pill } from "./ui";

const percent = (x: number) => `${Math.round(100 * x)}%`;

export function Beads({ molecule, theme, selected, onSelect }: { molecule: MoleculeResult; theme: ChartTheme; selected: number | null; onSelect: (k: number | null) => void }) {
  const published = molecule.origin === "published";
  return (
    <div className="divide-y divide-line">
      {molecule.beads.map((bead, k) => {
        const detail = molecule.detail[k];
        const votes = detail?.votes ?? [];
        const open = selected === k;
        const atoms = bead.atoms.length ? bead.atoms.map((a) => molecule.atomNames[a] || `${molecule.chem.atoms[a].el}${a + 1}`).join(" ") : "at the centre of the ring";
        return (
          <div key={k} className={cx("transition-colors", open && "bg-raised/60")}>
            <button type="button" onClick={() => onSelect(open ? null : k)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
              <span className="w-10 shrink-0 text-[12px] font-semibold text-muted">{beadName(bead, k, molecule.chem)}</span>
              <span className="w-16 shrink-0 font-mono text-[13px] font-semibold" style={{ color: familyColour(bead.type, theme) }}>
                {bead.type}
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted" title={atoms}>
                {atoms}
              </span>
              {bead.charge !== 0 && <Pill tone="warn">{bead.charge > 0 ? `+${bead.charge}` : bead.charge}</Pill>}
              {!published && votes.length > 0 && (
                <span className="w-12 shrink-0 text-right text-[12px] tabular-nums text-muted" title="how much of the vote this type got">
                  {percent(votes[0].part)}
                </span>
              )}
              <ChevronRight className={cx("size-3.5 shrink-0 text-muted transition-transform", open && "rotate-90")} />
            </button>
            {open && (
              <div className="space-y-2 px-4 pb-3 pl-[72px] text-[12.5px] text-muted">
                {published ? (
                  <p>Taken from the published model, not predicted.</p>
                ) : (
                  <>
                    <p>
                      {detail.mappingProbability < 1 && <>These atoms belong together in {percent(detail.mappingProbability)} of the mappings this molecule allows. </>}
                      {votes.length > 1 && (
                        <>
                          Other types that fit: {votes.slice(1, 4).map((v) => `${v.type} (${percent(v.part)})`).join(", ")}.
                        </>
                      )}
                    </p>
                    {!!votes[0]?.evidence.length && (
                      <ul className="space-y-0.5">
                        {votes[0].evidence.map((e) => (
                          <li key={`${e.id}-${e.similarity}`}>
                            like the {bead.type} bead of <span className="text-ink">{e.name || e.id}</span> · match {percent(e.similarity)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
