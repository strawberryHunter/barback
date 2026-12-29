/** Every bead at once, each with the types that fit it; opening one shows the published beads behind each type. */
import { Check, ChevronRight, Circle, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Evidence, MoleculeResult } from "../lib/analyze";
import { familyColour } from "../lib/colours";
import { explainType } from "../lib/guide";
import { beadTypes } from "../lib/typing";
import { beadName } from "../lib/writers";
import { askSketches } from "../worker/client";
import type { Sketch } from "../worker/protocol";
import { BeadThumb } from "./Structure";
import { cx, FOCUS, Pill } from "./ui";

const percent = (x: number) => `${Math.round(100 * x)}%`;
const ALL_TYPES = ["R", "S", "T"].flatMap((size) => beadTypes(size));

/** The bars of the types that fit one bead, widest first. */
function Candidates({ votes, chosen, dark, onPick }: { votes: MoleculeResult["detail"][number]["votes"]; chosen: string; dark: boolean; onPick?: (type: string) => void }) {
  const top = votes.filter((v) => v.part >= 0.005).slice(0, 3);
  return (
    <div className="space-y-1">
      {top.map((vote) => {
        const colour = familyColour(vote.type);
        const agree = vote.byNetwork !== null && vote.bySimilar >= 0.3 && vote.byNetwork >= 0.3;
        return (
          <button
            key={vote.type}
            type="button"
            disabled={!onPick}
            onClick={() => onPick?.(vote.type)}
            title={
              vote.byNetwork === null
                ? `${percent(vote.bySimilar)} from the published beads that look like it`
                : vote.votesCount
                  ? `${percent(vote.bySimilar)} from the published beads that look like it, ${percent(vote.byNetwork)} from the network`
                  : `${percent(vote.byNetwork)} from the network, which answers alone here: no published bead is enough like this one to count (they would have said ${percent(vote.bySimilar)})`
            }
            className={cx("relative flex w-full items-center gap-2 overflow-hidden rounded-md px-2 py-1 text-left", FOCUS, onPick && "hover:bg-raised")}
          >
            <span className="absolute inset-y-0 left-0 rounded-md" style={{ width: `${Math.max(2, 100 * vote.part)}%`, background: dark ? colour.fillDark : colour.fill, opacity: dark ? 0.2 : 0.17 }} />
            <span className="relative w-14 shrink-0 text-[17.5px] font-semibold" style={{ color: dark ? colour.textDark : colour.text }}>
              {vote.type}
            </span>
            <span className="relative flex-1 truncate text-[16.5px] text-muted">{explainType(vote.type).level.words}</span>
            {agree && <Check className="relative size-3 shrink-0 text-accent" aria-label="the published beads and the network both say this" />}
            <span className="nums relative w-9 shrink-0 text-right text-[16.5px] text-muted">{percent(vote.part)}</span>
            {vote.type === chosen && <Circle className="relative size-2.5 shrink-0 fill-current text-accent" aria-label="in use" />}
          </button>
        );
      })}
    </div>
  );
}

/** The published beads a type was read off, drawn in their molecule. */
function Evidences({ evidence, type, sketches, dark }: { evidence: readonly Evidence[]; type: string; sketches: Map<string, Sketch>; dark: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {evidence.map((e) => {
        const sketch = sketches.get(e.key);
        return (
          <figure key={`${e.key}-${e.atoms.join()}`} className="w-[126px] overflow-hidden rounded-lg border border-line bg-paper">
            {sketch ? (
              <BeadThumb chem={sketch.chem} flat={sketch.flat} atoms={e.atoms} type={type} dark={dark} width={124} height={74} />
            ) : (
              <div className="h-[74px] w-[124px] animate-pulse bg-raised" />
            )}
            <figcaption className="border-t border-line px-1.5 py-1 text-[16px] leading-tight text-muted" title={`${e.name || e.id}: ${percent(e.similarity)} alike`}>
              <span className="block truncate">{e.name || e.id}</span>
              <span className="block">{percent(e.similarity)} alike</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

export function Beads({
  molecule,
  dark,
  selected,
  onSelect,
  onType,
  onReset,
}: {
  molecule: MoleculeResult;
  dark: boolean;
  selected: number | null;
  onSelect: (k: number | null) => void;
  onType?: (bead: number, type: string) => void;
  onReset?: (bead: number) => void;
}) {
  const [sketches, setSketches] = useState<Map<string, Sketch>>(new Map());
  const wanted = useMemo(() => {
    if (selected === null) return [];
    const keys = (molecule.detail[selected]?.votes ?? []).slice(0, 3).flatMap((v) => v.evidence.map((e) => e.key));
    return [...new Set(keys)];
  }, [molecule, selected]);

  useEffect(() => {
    const missing = wanted.filter((k) => !sketches.has(k));
    if (!missing.length) return;
    let gone = false;
    void askSketches(missing)
      .then((list) => {
        if (gone) return;
        setSketches((before) => new Map([...before, ...list.map((s) => [s.key, s] as const)]));
      })
      .catch((error: unknown) => console.warn("the published beads could not be drawn:", error));
    return () => {
      gone = true;
    };
  }, [wanted, sketches]);

  const published = molecule.origin === "published";
  const siteOf = new Map(molecule.sites.map((s) => [s.bead, s]));

  return (
    <div className="divide-y divide-line">
      {molecule.beads.map((bead, k) => {
        const detail = molecule.detail[k];
        const votes = detail?.votes ?? [];
        const open = selected === k;
        const colour = familyColour(bead.type);
        const site = siteOf.get(k);
        const atoms = bead.atoms.length ? bead.atoms.map((a) => molecule.atomNames[a] || `${molecule.chem.atoms[a].el}${a + 1}`).join(" ") : "no atoms of its own";
        return (
          <div key={k} className={cx(open && "bg-side")}>
            <button type="button" onClick={() => onSelect(open ? null : k)} aria-expanded={open} className={cx("flex w-full items-center gap-2.5 px-3 py-2 text-left", FOCUS)}>
              <ChevronRight className={cx("size-3.5 shrink-0 text-muted transition-transform", open && "rotate-90")} />
              <span className="w-9 shrink-0 text-[16.5px] text-muted">{beadName(bead, k, molecule.chem)}</span>
              <span className="w-14 shrink-0 text-[17.5px] font-semibold" style={{ color: dark ? colour.textDark : colour.text }}>
                {bead.type}
              </span>
              <span className="min-w-0 flex-1 truncate text-[16.5px] text-muted" title={atoms}>
                {atoms}
              </span>
              {site && <Pill>virtual site</Pill>}
              {bead.charge !== 0 && <Pill tone="warn">{bead.charge > 0 ? `+${bead.charge}` : bead.charge}</Pill>}
              {molecule.proposed[k] !== undefined && <Pill tone="accent">by hand</Pill>}
              {!published && detail && <span className="nums w-9 shrink-0 text-right text-[16.5px] text-muted">{percent(detail.mappingProbability)}</span>}
            </button>

            {open && (
              <div className="space-y-3 px-3 pb-3">
                {site && (
                  <p className="text-[16.5px] text-muted">
                    This bead carries no mass. Its place follows from {site.from.length ? site.from.map((j) => beadName(molecule.beads[j], j, molecule.chem)).join(", ") : "the beads around it"}, as a{" "}
                    {site.kind === "centre" ? "centre of a ring of beads" : site.kind === "out" ? "point off their plane" : "point in their plane"}.
                  </p>
                )}
                {votes.length > 0 ? (
                  <>
                    <div>
                      <h3 className="mb-1 text-[16.5px] font-semibold text-ink">
                        {published ? "What the other published models would say" : "Types that fit these atoms"}
                      </h3>
                      <Candidates votes={votes} chosen={bead.type} dark={dark} onPick={onType ? (type) => onType(k, type) : undefined} />
                    </div>
                    {votes[0].evidence.length > 0 && (
                      <div>
                        <h3 className="mb-1.5 text-[16.5px] font-semibold text-ink">Published beads like it</h3>
                        <Evidences evidence={votes[0].evidence} type={votes[0].type} sketches={sketches} dark={dark} />
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[16.5px] text-muted">The type comes straight from the published topology.</p>
                )}
                {onType && (
                  <div className="flex items-center gap-2">
                    <label className="text-[16.5px] text-muted" htmlFor={`type-${k}`}>
                      Set the type
                    </label>
                    <select
                      id={`type-${k}`}
                      value={bead.type}
                      onChange={(e) => onType(k, e.target.value)}
                      className={cx("h-9 min-w-0 flex-1 rounded-lg border border-line bg-paper px-2 text-[17.5px] text-ink", FOCUS)}
                    >
                      {!ALL_TYPES.includes(bead.type) && <option value={bead.type}>{bead.type}</option>}
                      {(["R", "S", "T"] as const).map((size) => (
                        <optgroup key={size} label={size === "R" ? "Regular" : size === "S" ? "Small" : "Tiny"}>
                          {beadTypes(size).map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {molecule.proposed[k] !== undefined && onReset && (
                      <button type="button" onClick={() => onReset(k)} className={cx("inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2 text-[16.5px] text-muted hover:bg-raised", FOCUS)}>
                        <RotateCcw className="size-3" /> Back to {molecule.proposed[k]}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
