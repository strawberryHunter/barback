/**
 * One molecule on its way through the engine, drawn step by step. Everything shown was given by the engine itself and
 * is read from validation/walk.json, which scripts/walk.ts writes; a test fails when the two no longer agree.
 */
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import walkFile from "../../validation/walk.json";
import { familyColour } from "../lib/colours";
import { depict } from "../lib/depict";
import type { Chem } from "../lib/perceive";
import type { Bead } from "../lib/writers";
import type { Walk, WalkBead } from "../../scripts/walk";
import { BeadThumb, CutThumb, Structure } from "./Structure";
import { cx } from "./ui";

export const WALK = walkFile as unknown as Walk;

const pct = (part: number) => `${(100 * part).toFixed(part < 0.1 ? 1 : 0)} %`;

/** What is read off the chemistry of a molecule, in words: its hydrogens, its aromatic rings and its other double bonds. */
export function chemistryWords(chem: Pick<Chem, "atoms" | "bonds" | "order" | "rings" | "aromatic">): string[] {
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const hydrogens = chem.atoms.reduce((t, a) => t + a.nH, 0);
  const rings = chem.rings.filter((r) => r.every((a) => chem.aromatic[a])).length;
  const double = chem.bonds.filter(([i, j], k) => chem.order[k] === 2 && !(chem.aromatic[i] && chem.aromatic[j])).length;
  return [count(chem.atoms.length, "heavy atom"), count(hydrogens, "hydrogen"), count(rings, "aromatic ring"), count(double, "other double bond")];
}

/** The molecule with these beads, as the drawings of the app take it. */
export function drawn(walk: Pick<Walk, "chem" | "flat" | "name">, beads: readonly { atoms: number[]; type: string }[]) {
  const full = beads.map((b): Bead => ({ atoms: b.atoms, shared: [], w0: [], h0: [], centreOf: [], type: b.type, charge: 0 }));
  return { name: walk.name, chem: walk.chem, flat: walk.flat, xyz: [], beads: full };
}

/** The bead whose type is the closest call: the one that shows best what two answers are good for. */
export function closestCall(beads: readonly WalkBead[]): WalkBead {
  return beads.reduce((a, b) => (b.votes[0].mean < a.votes[0].mean ? b : a));
}

const ANSWER = drawn(WALK, WALK.cuts[0].beads);

/** The atoms and bonds as they were worked out, with nothing marked. */
export function ChemistryFigure({ dark }: { dark: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
      <BeadThumb chem={WALK.chem} flat={WALK.flat} atoms={[]} dark={dark} width={230} height={190} bond={36} className="w-full max-w-[17rem]" />
      <ul className="text-[17px] leading-[1.8] text-ink">
        {chemistryWords(WALK.chem).map((w) => (
          <li key={w} className="nums">{w}</li>
        ))}
      </ul>
    </div>
  );
}

/** One dot for every published model that was compared, filled where it is this molecule. */
export function LookupFigure() {
  const across = 43;
  return (
    <div>
      <svg viewBox={`0 0 ${across * 10} ${Math.ceil(WALK.compared / across) * 10}`} className="block w-full max-w-[38rem]" aria-hidden="true">
        {Array.from({ length: WALK.compared }, (_, i) => (
          <circle key={i} cx={(i % across) * 10 + 5} cy={Math.floor(i / across) * 10 + 5} r={2.8} className={i < WALK.matches ? "fill-accent" : "fill-muted/35"} />
        ))}
      </svg>
      <p className="mt-3 text-[16px] text-muted">
        One dot is one published model. <span className="font-semibold text-ink">{WALK.matches === 0 ? `None of the ${WALK.compared} is ${WALK.name}` : `${WALK.matches} of ${WALK.compared} match`}</span>, so its model has to be worked out.
      </p>
    </div>
  );
}

/** A few of the groups of atoms that could be one bead. */
export function GroupsFigure({ dark }: { dark: boolean }) {
  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {WALK.someGroups.map((atoms, k) => (
          // a phone shows one bead fewer, and one rival fewer
          <li key={atoms.join()} className={cx("bg-canvas px-2 py-1.5", (k === 2 || k === 4) && "max-sm:hidden")}>
            <BeadThumb chem={WALK.chem} flat={WALK.flat} atoms={atoms} dark={dark} width={150} height={112} bond={22} className="mx-auto w-full max-w-[13rem]" />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[16px] text-muted">
        A few of the <span className="nums font-semibold text-ink">{WALK.groups}</span> groups in {WALK.name}.
      </p>
    </div>
  );
}

/** The most probable ways to cover the molecule, each with its share of the sum over all ways. */
export function CutsFigure({ dark }: { dark: boolean }) {
  return (
    <ol className="grid grid-cols-2 gap-x-4 gap-y-5 xl:grid-cols-4">
      {WALK.cuts.map((cut, k) => (
        <li key={k}>
          <div className={cx("border bg-canvas px-2 py-1.5", k === 0 ? "border-accent" : "border-transparent")}>
            <CutThumb chem={WALK.chem} flat={WALK.flat} beads={cut.beads} dark={dark} width={150} height={118} bond={23} className="mx-auto w-full max-w-[13rem]" title={`A way with ${cut.beads.length} beads, ${pct(cut.probability)}`} />
          </div>
          <div className="mt-2 h-2 bg-raised" aria-hidden="true">
            <div className={cx("h-full", k === 0 ? "bg-accent" : "bg-muted/60")} style={{ width: `${Math.max(0.6, 100 * cut.probability)}%` }} />
          </div>
          <p className={cx("mt-1 flex flex-wrap justify-between gap-x-2 text-[16px]", k === 0 ? "font-semibold text-ink" : "text-muted")}>
            <span className="nums">{pct(cut.probability)}</span>
            <span>{k === 0 ? "Chosen" : `${cut.beads.length} beads`}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

/** One bead, and how the two models and their mean see the types that fit it best. */
export function TypesFigure({ dark }: { dark: boolean }) {
  const bead = closestCall(WALK.beads);
  const ink = (type: string) => (dark ? familyColour(type).textDark : familyColour(type).text);
  const others = WALK.beads.filter((b) => b !== bead);
  const voices = [
    { key: "network", name: "Graph network" },
    { key: "trees", name: "Decision trees" },
    { key: "mean", name: "Mean of both" },
  ] as const;
  return (
    <div>
      <div className="grid items-center gap-x-8 gap-y-4 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
        <BeadThumb chem={WALK.chem} flat={WALK.flat} atoms={bead.atoms} type={bead.type} dark={dark} width={170} height={140} bond={26} className="w-full max-w-[13rem]" />
        <table className="w-full max-w-[36rem] table-fixed border-collapse text-[16px]">
          <thead>
            <tr className="text-left align-bottom">
              <th scope="col" className="w-[4.5rem] pb-1.5 font-semibold text-ink">Type</th>
              {voices.map((v) => (
                <th key={v.key} scope="col" className={cx("pb-1.5 pr-3 leading-tight", v.key === "mean" ? "font-semibold text-ink" : "font-normal text-muted")}>{v.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bead.votes.map((vote, k) => (
              <tr key={vote.type} className="border-t border-line">
                <th scope="row" className="py-2 text-left font-mono font-semibold" style={{ color: ink(vote.type) }}>{vote.type}</th>
                {voices.map((v) => (
                  <td key={v.key} className="py-2 pr-3">
                    <span className={cx("nums block", v.key === "mean" && k === 0 ? "font-semibold text-ink" : "text-muted")}>{pct(vote[v.key])}</span>
                    <span className="mt-1 block h-1.5 bg-raised" aria-hidden="true">
                      <span className={cx("block h-full", v.key === "mean" ? "bg-accent" : "bg-muted/60")} style={{ width: `${100 * vote[v.key]}%` }} />
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-[16px] text-muted">
        This is the closest call of the {WALK.beads.length} beads. The others:{" "}
        {others.map((b, k) => (
          <span key={b.name} className="whitespace-nowrap">
            {k > 0 && ", "}
            <span className="font-mono font-semibold" style={{ color: ink(b.type) }}>{b.type}</span> <span className="nums">{pct(b.votes[0].mean)}</span>
          </span>
        ))}
        .
      </p>
    </div>
  );
}

/** The finished beads beside the files that hold them. */
export function FilesFigure({ dark, action }: { dark: boolean; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="w-full max-w-[19rem]">
        <Structure molecule={ANSWER} dark={dark} width={300} fontSize={16} />
      </div>
      <ArrowRight className="size-6 shrink-0 text-muted max-sm:hidden" aria-hidden="true" />
      <div className="min-w-0">
        <ul className="divide-y divide-line border-y border-line text-[16px]">
          {WALK.files.map((f) => (
            <li key={f.name} className="flex items-baseline justify-between gap-6 py-1.5">
              <span className="font-mono text-ink">{f.name}</span>
              <span className="nums text-muted">{f.lines} lines</span>
            </li>
          ))}
        </ul>
        {action}
      </div>
    </div>
  );
}

/** Beads alone, as circles where their atoms were. */
function BeadsOnly({ dark }: { dark: boolean }) {
  const d = depict(ANSWER, 170, { low: 132 / 170, high: 132 / 170, labels: false });
  return (
    <svg viewBox={`0 0 ${d.width} ${d.height}`} className="mx-auto block w-full max-w-[13rem]" aria-hidden="true">
      {ANSWER.beads.map((b, k) => {
        const at = d.centres[k];
        const colour = familyColour(b.type);
        return at && <circle key={k} cx={at[0]} cy={at[1]} r={1.9 * d.reach} fill={dark ? colour.fillDark : colour.fill} fillOpacity={0.5} />;
      })}
    </svg>
  );
}

/** Beads to atoms: the beads, the atoms put inside them, and what is checked before they are handed over. */
export function BackFigure({ dark, checks }: { dark: boolean; checks: { name: string; value: string }[] }) {
  return (
    <ol className="grid gap-x-6 gap-y-5 sm:grid-cols-3">
      <li>
        <div className="bg-canvas px-2 py-1.5"><BeadsOnly dark={dark} /></div>
        <p className="mt-2 text-[16px] text-muted"><span className="font-semibold text-ink">The beads</span> of your run, and one structure of the molecule with its atoms.</p>
      </li>
      <li>
        <div className="bg-canvas px-2 py-1.5"><CutThumb chem={WALK.chem} flat={WALK.flat} beads={WALK.cuts[0].beads} dark={dark} width={150} height={118} bond={23} className="mx-auto w-full max-w-[13rem]" /></div>
        <p className="mt-2 text-[16px] text-muted"><span className="font-semibold text-ink">The atoms</span> go inside their bead and are pulled into shape.</p>
      </li>
      <li>
        <ul className="divide-y divide-line border-y border-line text-[16px]">
          {checks.map((c) => (
            <li key={c.name} className="flex items-baseline justify-between gap-4 py-1.5">
              <span className="text-ink">{c.name}</span>
              <span className="nums shrink-0 font-mono text-ink">{c.value}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[16px] text-muted"><span className="font-semibold text-ink">The checks.</span> A ring caught threaded is built again from another start.</p>
      </li>
    </ol>
  );
}
