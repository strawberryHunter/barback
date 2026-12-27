/**
 * What the bead types stand for. The ladder of levels is drawn by how much more water holds a bead than oil does,
 * which is what the levels are for; clicking one shows the chemical groups the published models give it.
 */
import { useEffect, useState } from "react";
import { familyColour } from "../lib/colours";
import { explainType, FAMILIES, LABELS, LEVELS, SIZES, type Family } from "../lib/guide";
import type { Example } from "../lib/examples";
import { askExamples } from "../worker/client";
import type { Sketch } from "../worker/protocol";
import { BeadThumb } from "./Structure";
import { cx, FOCUS, Pill } from "./ui";

const PULL = LEVELS.map((l) => l.water - l.oil);
const WIDEST = Math.max(...PULL.map(Math.abs));

/** Where in your molecule a type turns up. */
function yours(level: string, beads: { type: string; name: string }[]): string[] {
  return beads.filter((b) => explainType(b.type).level.id === level).map((b) => `${b.name} (${b.type})`);
}

export function Guide({ counts, dark, beads }: { counts: Record<string, number>; dark: boolean; beads: { type: string; name: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<{ of: string; examples: Example[]; sketches: Map<string, Sketch> } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    setFailed(null);
    void askExamples(open, 10)
      .then(({ of, examples, sketches }) => {
        if (!gone) setShown({ of, examples, sketches: new Map(sketches.map((s) => [s.key, s])) });
      })
      .catch((error: unknown) => {
        if (!gone) setFailed(error instanceof Error ? error.message : String(error));
      });
    return () => {
      gone = true;
    };
  }, [open]);

  const ladder = (family: Family) => LEVELS.filter((l) => l.family === family);
  const beadsOf = (level: string) => counts && Object.entries(counts).filter(([type]) => explainType(type).level.id === level).reduce((t, [, n]) => t + n, 0);

  const Level = ({ id, words, water, oil }: { id: string; words: string; water: number; oil: number }) => {
    const pull = water - oil;
    const colour = familyColour(id);
    const here = yours(id, beads);
    const isOpen = open === id;
    return (
      <div className={cx("border-b border-line last:border-0", isOpen && "bg-side")}>
        <button type="button" onClick={() => setOpen(isOpen ? null : id)} aria-expanded={isOpen} className={cx("flex w-full items-center gap-2 px-3 py-1.5 text-left", FOCUS, !isOpen && "hover:bg-raised")}>
          <span className="w-8 shrink-0 text-[13px] font-semibold" style={{ color: dark ? colour.textDark : colour.text }}>
            {id}
          </span>
          {/* water on the right, oil on the left, from the middle */}
          <span className="relative h-3.5 w-28 shrink-0 border-x border-line/70" aria-hidden="true">
            <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
            <span
              className="absolute inset-y-0.5 rounded-sm"
              style={{ background: dark ? colour.fillDark : colour.fill, opacity: dark ? 0.7 : 0.6, left: pull >= 0 ? "50%" : `${50 - (50 * -pull) / WIDEST}%`, width: `${(50 * Math.abs(pull)) / WIDEST}%` }}
            />
          </span>
          <span className="nums w-14 shrink-0 text-[11.5px] text-muted" title="how much more strongly water holds this bead than a carbon chain does">
            {pull >= 0 ? "+" : "\u2212"}
            {Math.abs(pull).toFixed(2)}
          </span>
          <span className="min-w-0 flex-1 truncate text-[12px] text-muted">{words}</span>
          {here.length > 0 && <Pill tone="accent">in yours</Pill>}
          <span className="nums w-8 shrink-0 text-right text-[11.5px] text-muted">{beadsOf(id) || ""}</span>
        </button>
        {isOpen && (
          <div className="space-y-2 px-3 pb-3">
            {here.length > 0 && <p className="text-[12px] text-accent">In your molecule: {here.join(", ")}</p>}
            <p className="text-[12px] text-muted">
              Water holds a regular {id} bead with {water.toFixed(2)} kJ/mol, a C1 carbon chain with {oil.toFixed(2)} kJ/mol.
            </p>
            {failed && <p className="text-[12px] text-warn">{failed}</p>}
            {shown?.of === id && (
              shown.examples.length ? (
                <div className="flex flex-wrap gap-2">
                  {shown.examples.slice(0, 10).map((e) => {
                    const sketch = shown.sketches.get(e.key);
                    return (
                      <figure key={`${e.type}-${e.key}-${e.atoms.join()}`} className="w-[126px] overflow-hidden rounded-lg border border-line bg-paper">
                        {sketch ? <BeadThumb chem={sketch.chem} flat={sketch.flat} atoms={e.atoms} type={e.type} dark={dark} width={124} height={74} /> : <div className="h-[74px] w-[124px] animate-pulse bg-raised" />}
                        <figcaption className="border-t border-line px-1.5 py-1 text-[10.5px] leading-tight text-muted">
                          <span className="block font-semibold" style={{ color: dark ? familyColour(e.type).textDark : familyColour(e.type).text }}>
                            {e.type}
                            {e.molecules > 1 && <span className="font-normal text-muted"> in {e.molecules} models</span>}
                          </span>
                          <span className="block truncate" title={e.name || e.id}>
                            {e.name || e.id}
                          </span>
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[12px] text-muted">No published model in the library has a bead of this level.</p>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-[12.5px] leading-relaxed text-muted">
        A Martini 3 type is a size, a family, a level and sometimes a label: <span className="font-semibold text-ink">SN4a</span> is a small, intermediate bead at level 4 that accepts a hydrogen bond. The
        bar shows how much more strongly water holds the bead than a carbon chain does, in kJ/mol — that is what the level sets. Open a level to see the chemical groups the published models give it.
      </p>

      {(Object.keys(FAMILIES) as Family[]).map((family) => (
        <section key={family} className="overflow-hidden rounded-xl border border-line">
          <header className="flex items-baseline gap-2 border-b border-line bg-side px-3 py-2">
            <span className="text-[13px] font-semibold" style={{ color: dark ? familyColour(`${family}1`).textDark : familyColour(`${family}1`).text }}>
              {family}
            </span>
            <h3 className="text-[13px] font-semibold text-ink">{FAMILIES[family].name}</h3>
            <p className="min-w-0 flex-1 truncate text-[12px] text-muted">{FAMILIES[family].words}</p>
          </header>
          {ladder(family).map((l) => (
            <Level key={l.id} id={l.id} words={l.words} water={l.water} oil={l.oil} />
          ))}
        </section>
      ))}

      <section className="overflow-hidden rounded-xl border border-line">
        <header className="border-b border-line bg-side px-3 py-2">
          <h3 className="text-[13px] font-semibold text-ink">Sizes</h3>
        </header>
        <dl className="divide-y divide-line">
          {SIZES.map((s) => (
            <div key={s.letter} className="flex gap-3 px-3 py-2">
              <dt className="w-8 shrink-0 text-[13px] font-semibold text-ink">{s.letter}</dt>
              <dd className="text-[12px] text-muted">
                <span className="text-ink">{s.name}.</span> {s.words} Mass {s.mass} u, it starts to push another bead away at {s.sigma.toFixed(2)} nm.
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="overflow-hidden rounded-xl border border-line">
        <header className="border-b border-line bg-side px-3 py-2">
          <h3 className="text-[13px] font-semibold text-ink">Labels</h3>
        </header>
        <dl className="divide-y divide-line">
          {LABELS.map((l) => (
            <div key={l.letter} className="flex gap-3 px-3 py-2">
              <dt className="w-8 shrink-0 text-[13px] font-semibold text-ink">{l.letter}</dt>
              <dd className="text-[12px] text-muted">
                <span className="text-ink">{l.name}.</span> {l.words}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="text-[11.5px] leading-relaxed text-muted">
        The numbers are read off the interaction table of martini_v3.0.0.itp; the groups named for a level are the ones its published beads are made of. Counts on the right are how many beads of that
        level the 345 published models in Barback hold.
      </p>
    </div>
  );
}
