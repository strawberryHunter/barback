/**
 * What the bead types stand for, in pictures: a published molecule cut into beads, how to read a name, the three sizes
 * to scale, every level on one line from oil to water, and for each level the chemical groups that have it.
 */
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { familyColour } from "../lib/colours";
import type { Example } from "../lib/examples";
import { barOn, barReach, explainType, FAMILIES, heldMore, LABELS, ladderMarks, LANES, LEVELS, nameParts, pullOf, signed, SIZES, type Family, type Level, type NamePart } from "../lib/guide";
import { askExamples, askSketches } from "../worker/client";
import type { Sketch } from "../worker/protocol";
import { BeadThumb, Structure } from "./Structure";
import { cx, FOCUS, Pill } from "./ui";


/** The published models the pictures are drawn from: one with three kinds of bead, and one for each size. */
const WHOLE = "sm:PBZOA";
const OF_SIZE: Record<"R" | "S" | "T", string> = { R: "sol:OCT", S: "sm:CHEX", T: "sm:BENZ" };

/** The two levels the bar is explained with: one that water holds more, one that oil holds more. */
const SHOWN = ["P1", "C1"];

/** Types to try in the picture of a name when no molecule is open. */
const TRY = ["C1", "SC3", "TC5e", "SN4a", "P1", "SQ5n"];

/** Pixels to a nanometre in the picture of the sizes. */
const NM = 190;

const ROLE: Record<NamePart["role"], string> = { size: "Size", family: "Family", level: "Level", label: "Label" };

/** A published model as the drawing takes it. */
const drawn = (s: Sketch) => ({ chem: s.chem, name: s.name, xyz: [], flat: s.flat, beads: s.beads.map((b) => ({ ...b, shared: [], charge: 0 })) });

function Waiting({ className }: { className: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-raised", className)} />;
}

function Figure({ number, title, caption, children }: { number: number; title: string; caption: ReactNode; children: ReactNode }) {
  return (
    <figure className="overflow-hidden rounded-xl border border-line">
      <div className="p-4 sm:p-5">{children}</div>
      <figcaption className="border-t border-line bg-side px-4 py-3 text-[13.5px] leading-relaxed text-ink sm:px-5">
        <span className="font-semibold">
          Figure {number}. {title}
        </span>{" "}
        {caption}
      </figcaption>
    </figure>
  );
}

/**
 * The bar of a level, with its two ends named: oil at the left, water at the right, and a tick in the middle where both
 * hold the bead alike. The bar runs from the tick as far as `pull` is of `reach` (both kJ/mol). With `scale` the three
 * numbers stand under the track.
 */
function Meter({ pull, reach, fill, scale = false }: { pull: number; reach: number; fill: string; scale?: boolean }) {
  const { from, width, end } = barOn(pull, reach);
  return (
    <span className={cx("flex items-center gap-2.5 text-[13px] text-ink", scale && "pb-7")} aria-hidden="true">
      <span className="shrink-0">oil</span>
      <span className="relative block h-6 min-w-0 flex-1">
        <span className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-full border border-line bg-raised" />
        <span className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full" style={{ left: `${from}%`, width: `${width}%`, background: fill }} />
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-ink/70" />
        <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper" style={{ left: `${end}%`, background: fill }} />
        {scale && (
          <>
            <span className="nums absolute left-0 top-full mt-1 whitespace-nowrap text-muted">{signed(-reach, 0)}</span>
            <span className="nums absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap text-muted">0</span>
            <span className="nums absolute right-0 top-full mt-1 whitespace-nowrap text-muted">{signed(reach, 0)} kJ/mol</span>
          </>
        )}
      </span>
      <span className="shrink-0">water</span>
    </span>
  );
}

/** Every level on one line from oil to water, the families that go together on a line of their own. */
function Line({ dark }: { dark: boolean }) {
  const [W, LEFT, RIGHT, FROM, TO] = [920, 28, 28, -1.6, 5.9];
  const x = (v: number) => LEFT + ((v - FROM) / (TO - FROM)) * (W - LEFT - RIGHT);
  const lanes = LANES.map((lane, i) => ({ ...lane, y: 100 + 92 * i, marks: ladderMarks(lane.families) }));
  const H = lanes[lanes.length - 1].y + 100;
  const axis = H - 46;
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[860px]" role="img" aria-label="All levels on one line: from C1, which oil holds 1.33 kJ/mol more than water does, to D, which water holds 5.64 kJ/mol more.">
        <line x1={x(0)} x2={x(0)} y1={32} y2={axis} className="stroke-muted" strokeWidth={1} strokeDasharray="4 4" />
        <text x={x(0) - 12} y={22} textAnchor="end" fontSize={16} className="fill-ink">
          oil holds it more
        </text>
        <text x={x(0) + 12} y={22} textAnchor="start" fontSize={16} className="fill-ink">
          water holds it more
        </text>
        {lanes.map((lane) => (
          <g key={lane.name}>
            <text x={LEFT} y={lane.y - 40} fontSize={16} className="fill-muted stroke-paper" strokeWidth={12} paintOrder="stroke" strokeLinejoin="round">
              {lane.name}
            </text>
            <line x1={LEFT} x2={W - RIGHT} y1={lane.y} y2={lane.y} className="stroke-line" strokeWidth={1.5} />
            {lane.marks.map((mark) => {
              const colour = familyColour(`${mark.family}1`);
              return (
                <g key={mark.ids.join()}>
                  <circle cx={x(mark.pull)} cy={lane.y} r={6.5} fill={dark ? colour.fillDark : colour.fill} className="stroke-paper" strokeWidth={1.5} />
                  <text x={x(mark.pull)} y={mark.side === 1 ? lane.y - 14 : lane.y + 27} textAnchor="middle" fontSize={16} fontWeight={700} fill={dark ? colour.textDark : colour.text} className="stroke-paper" strokeWidth={5} paintOrder="stroke" strokeLinejoin="round">
                    {mark.ids.join(" ")}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
        <line x1={LEFT} x2={W - RIGHT} y1={axis} y2={axis} className="stroke-muted" strokeWidth={1} />
        {[-1, 0, 1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={axis} y2={axis + 6} className="stroke-muted" strokeWidth={1} />
            <text x={x(v)} y={axis + 24} textAnchor="middle" fontSize={16} className="nums fill-ink">
              {v === 0 ? "0" : signed(v, 0)}
            </text>
          </g>
        ))}
        <text x={W - RIGHT} y={axis + 42} textAnchor="end" fontSize={16} className="fill-muted">
          kJ/mol, water minus oil
        </text>
      </svg>
    </div>
  );
}

export function Guide({ counts, dark, beads }: { counts: Record<string, number>; dark: boolean; beads: { type: string; name: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [examples, setExamples] = useState<Map<string, Example[]>>(new Map());
  const [sketches, setSketches] = useState<Map<string, Sketch>>(new Map());
  const [failed, setFailed] = useState<string | null>(null);
  const [typed, setTyped] = useState("SN4a");

  const keep = (more: readonly Sketch[]) => setSketches((before) => new Map([...before, ...more.map((s) => [s.key, s] as const)]));

  // the molecules of the pictures first, then the two most common groups of every level, one level at a time
  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const first = await askSketches([WHOLE, ...Object.values(OF_SIZE)]);
        if (gone) return;
        keep(first);
        for (const l of LEVELS) {
          const got = await askExamples(l.id, 2);
          if (gone) return;
          setExamples((before) => new Map(before).set(l.id, got.examples));
          keep(got.sketches);
        }
      } catch (error) {
        if (!gone) setFailed(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      gone = true;
    };
  }, []);

  // an opened level shows up to ten of its groups
  useEffect(() => {
    if (!open) return;
    let gone = false;
    void askExamples(open, 10)
      .then((got) => {
        if (gone) return;
        setExamples((before) => new Map(before).set(open, got.examples));
        keep(got.sketches);
      })
      .catch((error: unknown) => {
        if (!gone) setFailed(error instanceof Error ? error.message : String(error));
      });
    return () => {
      gone = true;
    };
  }, [open]);

  const tint = (type: string) => {
    const colour = familyColour(type);
    return { text: dark ? colour.textDark : colour.text, fill: dark ? colour.fillDark : colour.fill };
  };
  const beadsOf = (level: string) => Object.entries(counts).filter(([type]) => explainType(type).level.id === level).reduce((t, [, n]) => t + n, 0);
  const yours = (level: string) => beads.filter((b) => explainType(b.type).level.id === level).map((b) => `${b.name} (${b.type})`);

  const whole = sketches.get(WHOLE);
  const kinds = useMemo(() => {
    if (!whole) return [];
    const seen = new Map<string, number>();
    for (const b of whole.beads) seen.set(b.type, (seen.get(b.type) ?? 0) + 1);
    return [...seen].map(([type, count]) => ({ type, count, says: nameParts(type).map((p) => p.name).join(", ") }));
  }, [whole]);
  const shared = whole ? whole.chem.atoms.filter((_, a) => whole.beads.filter((b) => b.atoms.includes(a)).length > 1).length : 0;

  const read = useMemo(() => {
    const type = typed.trim();
    if (!type) return { type, parts: null, level: null, wrong: null };
    try {
      return { type, parts: nameParts(type), level: explainType(type).level, wrong: null };
    } catch (error) {
      return { type, parts: null, level: null, wrong: error instanceof Error ? error.message : String(error) };
    }
  }, [typed]);
  const tries = beads.length ? [...new Set(beads.map((b) => b.type))].slice(0, 8) : TRY;

  const thumbOf = (e: Example, width: number, height: number, bond: number) => {
    const sketch = sketches.get(e.key);
    return sketch ? <BeadThumb chem={sketch.chem} flat={sketch.flat} atoms={e.atoms} type={e.type} dark={dark} width={width} height={height} bond={bond} /> : <div className="animate-pulse bg-raised" style={{ aspectRatio: `${width} / ${height}` }} />;
  };

  const row = (l: Level) => {
    const pull = pullOf(l);
    const colour = tint(l.id);
    const here = yours(l.id);
    const isOpen = open === l.id;
    const found = examples.get(l.id);
    const count = beadsOf(l.id);
    return (
      <div key={l.id} className={cx("border-b border-line last:border-0", isOpen && "bg-side")}>
        <button
          type="button"
          onClick={() => setOpen(isOpen ? null : l.id)}
          aria-expanded={isOpen}
          className={cx("grid w-full gap-x-6 gap-y-2.5 px-4 py-3.5 text-left sm:grid-cols-[21rem_minmax(0,1fr)_auto] sm:items-center", FOCUS, !isOpen && "hover:bg-raised")}
        >
          {/* what the level is called, its number in words, and the bar that draws the number */}
          <span className="block min-w-0">
            <span className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5">
              <span className="min-w-[2.75rem] text-[16px] font-semibold" style={{ color: colour.text }}>
                {l.id}
              </span>
              <span className="nums text-[14px] font-semibold text-ink">{signed(pull)} kJ/mol</span>
              {/* on a phone the words go on a line of their own, so that the arrow stays beside the number */}
              <span className="order-last basis-full text-[13px] text-ink sm:order-none sm:basis-auto">{heldMore(pull)}</span>
              <ChevronDown className={cx("ml-auto size-5 shrink-0 self-center text-muted sm:hidden", isOpen && "rotate-180")} aria-hidden="true" />
            </span>
            <Meter pull={pull} reach={barReach(l.family)} fill={colour.fill} />
          </span>
          <span className="block min-w-0">
            <span className="block text-[14px] leading-snug text-ink">{l.words}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
              {count ? `${count.toLocaleString("en-US")} ${count === 1 ? "bead" : "beads"} in the published models` : "No bead in the published models"}
              {here.length > 0 && <Pill tone="accent">in yours</Pill>}
            </span>
          </span>
          <span className="hidden items-center gap-3 sm:flex">
            {/* the most common group from 1320 px, the second from 1640 px: the words keep their room */}
            <span className="hidden shrink-0 gap-2 min-[1320px]:flex">
              {(found ?? []).slice(0, 2).map((e, k) => (
                <span key={`${e.type}-${e.key}-${e.atoms.join()}`} className={cx("w-[166px] overflow-hidden rounded-md border border-line bg-paper", k === 0 ? "block" : "hidden min-[1640px]:block")}>
                  {thumbOf(e, 164, 96, 26)}
                  <span className="block truncate border-t border-line px-1.5 py-0.5 text-[12px] text-ink">
                    <span className="font-semibold" style={{ color: tint(e.type).text }}>
                      {e.type}
                    </span>{" "}
                    {e.name || e.id}
                  </span>
                </span>
              ))}
              {!found && <span className="block h-[122px] w-[166px] animate-pulse rounded-md bg-raised" />}
            </span>
            <ChevronDown className={cx("size-5 shrink-0 text-muted", isOpen && "rotate-180")} aria-hidden="true" />
          </span>
        </button>
        {isOpen && (
          <div className="space-y-3 px-4 pb-4 text-[14px] leading-relaxed text-ink">
            {here.length > 0 && <p className="text-accent">In your molecule: {here.join(", ")}</p>}
            <p>
              The attraction between a regular {l.id} bead and water is {l.water.toFixed(2)} kJ/mol deep, between it and oil (a carbon chain, the C1 bead) {l.oil.toFixed(2)} kJ/mol.{" "}
              {pull >= 0 ? "Water" : "Oil"} holds it <span className="nums font-semibold">{Math.abs(pull).toFixed(2)} kJ/mol</span> more: that difference is the number of the row, and the bar draws it.
            </p>
            {found &&
              (found.length ? (
                <>
                  <p>
                    {found.length === 1 ? "The one chemical group" : `The ${Math.min(found.length, 10)} chemical groups`} the published models give it{found.length > 10 ? ", the most common first" : ""}, each marked in the smallest
                    molecule that shows it:
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {found.slice(0, 10).map((e) => (
                      <figure key={`${e.type}-${e.key}-${e.atoms.join()}`} className="w-[186px] overflow-hidden rounded-lg border border-line bg-paper">
                        {thumbOf(e, 184, 116, 26)}
                        <figcaption className="border-t border-line px-2 py-1.5 text-[12px] leading-snug text-ink">
                          <span className="block">
                            <span className="font-semibold" style={{ color: tint(e.type).text }}>
                              {e.type}
                            </span>
                            {e.molecules > 1 && ` in ${e.molecules} models`}
                          </span>
                          <span className="block truncate" title={e.name || e.id}>
                            {e.name || e.id}
                          </span>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </>
              ) : (
                <p>No published model in the library has a bead of this level, so there is no group to draw.</p>
              ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {failed && (
        <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[14px] text-warn">
          The drawings could not be made: {failed}
        </p>
      )}

      <Figure
        number={1}
        title="One bead stands for a few atoms."
        caption={
          whole ? (
            <>
              {whole.name.replace(/^./, (first) => first.toUpperCase())} has {whole.chem.atoms.length} heavy atoms; its published Martini 3 model has {whole.beads.length} beads.
              {shared > 0 && ` Where two strokes overlap, the atom counts for both beads: ${shared} atoms of the ring here.`}
            </>
          ) : (
            "A published model, drawn with its beads."
          )
        }
      >
        <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div>{whole ? <Structure molecule={drawn(whole)} dark={dark} fontSize={17} /> : <Waiting className="h-[220px]" />}</div>
          <div className="space-y-3 text-[14px] leading-relaxed text-ink">
            <p>
              Martini 3 does not follow every atom. Two to four heavy atoms, with their hydrogens, become one particle: a <strong className="font-semibold">bead</strong>. Each coloured stroke lies over the atoms
              of one bead.
            </p>
            <p>
              The <strong className="font-semibold">type</strong> written beside a bead says how strongly water, oil and other beads hold it. That is all the force field knows about the atoms inside.
            </p>
            {kinds.length > 0 && (
              <ul className="space-y-1.5">
                {kinds.map(({ type, count, says }) => (
                  <li key={type} className="flex items-baseline gap-2">
                    <span className="inline-block size-3 shrink-0 translate-y-px rounded-full" style={{ background: tint(type).fill }} aria-hidden="true" />
                    <span>
                      <span className="font-semibold" style={{ color: tint(type).text }}>
                        {type}
                      </span>
                      {count > 1 && <span className="text-muted"> ({count} beads)</span>}: {says}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Figure>

      <Figure
        number={2}
        title="How to read a type."
        caption="A type is a size, a family, a level and sometimes labels, written in that order. A regular bead writes no letter for its size: N4, not RN4. Type any Martini 3 type above to take it apart."
      >
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="read-type" className="text-[14px] text-ink">
            Type
          </label>
          <input
            id="read-type"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            className={cx("h-10 w-32 rounded-lg border border-line bg-paper px-3 text-[16px] font-semibold text-ink", FOCUS)}
          />
          <span className="ml-1 text-[13.5px] text-muted">{beads.length ? "in your molecule:" : "or try"}</span>
          {tries.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTyped(type)}
              aria-pressed={read.type === type}
              className={cx("h-9 rounded-full border px-3 text-[14px] font-semibold", FOCUS, read.type === type ? "border-accent/60 bg-accent/10" : "border-line hover:bg-raised")}
              style={{ color: tint(type).text }}
            >
              {type}
            </button>
          ))}
        </div>
        {read.wrong && (
          <p role="alert" className="mt-4 text-[14px] text-warn">
            {read.wrong}. A type looks like SN4a: an S or a T for a small or a tiny bead, a family (P, N, C, X, Q or D), a level, then labels.
          </p>
        )}
        {!read.type && <p className="mt-4 text-[14px] text-muted">Write a type, such as SN4a.</p>}
        {read.parts && read.level && (
          <>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {read.parts.map((part, k) => (
                <li key={`${part.role}-${k}`} className="rounded-lg border border-line p-3.5">
                  <p className="text-[13px] text-muted">{ROLE[part.role]}</p>
                  <p className="mt-1 flex h-[48px] items-end">
                    {part.text ? (
                      <span className="text-[34px] font-semibold leading-none" style={{ color: part.role === "family" || part.role === "level" ? tint(read.level.id).text : undefined }}>
                        {part.text}
                      </span>
                    ) : (
                      <span className="rounded-md border border-dashed border-line px-2 py-1 text-[13.5px] text-muted">no letter</span>
                    )}
                  </p>
                  <p className="mt-2.5 text-[14.5px] font-semibold text-ink">{part.name}</p>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-ink">{part.words}</p>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-[14px] leading-relaxed text-ink">
              A regular {read.level.id} bead and water attract each other with {read.level.water.toFixed(2)} kJ/mol, the bead and oil (a carbon chain, the C1 bead) with {read.level.oil.toFixed(2)} kJ/mol:{" "}
              {pullOf(read.level) >= 0 ? "water holds it" : "oil holds it"} <span className="nums font-semibold">{Math.abs(pullOf(read.level)).toFixed(2)} kJ/mol</span> more strongly than{" "}
              {pullOf(read.level) >= 0 ? "oil" : "water"} does.
            </p>
          </>
        )}
      </Figure>

      <Figure
        number={3}
        title="Three sizes, drawn to scale."
        caption={`Each circle is as wide as the distance from which two beads of that size push each other away: ${SIZES.map((s) => s.sigma.toFixed(2)).join(", ")} nm. Below each, a published model made of beads of that size only.`}
      >
        <div className="grid gap-4 md:grid-cols-3">
          {SIZES.map((s) => {
            const sketch = sketches.get(OF_SIZE[s.letter]);
            const across = Math.round(s.sigma * NM);
            return (
              <div key={s.letter} className="flex flex-col items-center rounded-lg border border-line p-3.5 text-center">
                <div className="flex h-[96px] items-center" aria-hidden="true">
                  <span className="flex items-center justify-center rounded-full border-2 border-muted bg-raised text-[20px] font-semibold text-ink" style={{ width: across, height: across }}>
                    {s.letter}
                  </span>
                </div>
                <p className="mt-2 text-[16px] font-semibold text-ink">{s.name}</p>
                <p className="nums text-[14px] text-ink">
                  {s.sigma.toFixed(2)} nm, {s.mass} u
                </p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink">{s.words}</p>
                <div className="mt-3 w-full border-t border-line pt-3">
                  {sketch ? (
                    <>
                      <Structure molecule={drawn(sketch)} dark={dark} fontSize={16} />
                      <p className="mt-1 text-[13px] text-muted">
                        {sketch.name}: {sketch.chem.atoms.length} heavy atoms, {sketch.beads.length} beads
                      </p>
                    </>
                  ) : (
                    <Waiting className="h-[120px]" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Figure>

      <Figure
        number={4}
        title="Every level between oil and water."
        caption="Where a level stands is one number: the depth of the attraction between a regular bead of the level and water, minus the same with oil, a straight carbon chain (the C1 bead). Both are read off the interaction table of martini_v3.0.0.itp. The further right, the more the bead prefers water. Within a family a higher level always sits further right."
      >
        <Line dark={dark} />
      </Figure>

      <div>
        <h2 className="text-[18px] font-semibold text-ink">Level by level</h2>
        <p className="mt-1.5 max-w-[78ch] text-[14px] leading-relaxed text-ink">
          One row for each level, with the chemical groups the published models give it. Open a row to see up to ten of those groups drawn.
        </p>
      </div>

      <section className="rounded-xl border border-line p-4 sm:p-5" aria-labelledby="read-a-row">
        <h3 id="read-a-row" className="text-[16px] font-semibold text-ink">
          How to read the bar of a row
        </h3>
        <p className="mt-1.5 max-w-[78ch] text-[14px] leading-relaxed text-ink">
          Every level has one number: how much more strongly water holds a regular bead of the level than oil does, in kJ/mol. Oil is a straight carbon chain, which Martini 3 builds from C1 beads. The bar
          draws that number. It starts at the tick in the middle, where water and oil hold the bead alike, and runs to the right when water holds the bead more and to the left when oil does.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {SHOWN.map((id) => {
            const l = LEVELS.find((level) => level.id === id);
            if (!l) throw new Error(`the level ${id} that explains the bar is not among the levels`);
            const pull = pullOf(l);
            const reach = barReach(l.family);
            const [more, less] = pull >= 0 ? ["Water", "oil"] : ["Oil", "water"];
            return (
              <div key={id} className="rounded-lg border border-line p-3.5">
                <p className="mb-2 flex flex-wrap items-baseline gap-x-2.5">
                  <span className="text-[16px] font-semibold" style={{ color: tint(id).text }}>
                    {id}
                  </span>
                  <span className="nums text-[14px] font-semibold text-ink">{signed(pull)} kJ/mol</span>
                  <span className="text-[13px] text-ink">{heldMore(pull)}</span>
                </p>
                <Meter pull={pull} reach={reach} fill={tint(id).fill} scale />
                <p className="mt-1 text-[14px] leading-relaxed text-ink">
                  {more} attracts a regular {id} bead with {(pull >= 0 ? l.water : l.oil).toFixed(2)} kJ/mol, {less} with {(pull >= 0 ? l.oil : l.water).toFixed(2)} kJ/mol. {more} holds it{" "}
                  <span className="nums font-semibold">{Math.abs(pull).toFixed(2)} kJ/mol</span> more, so the bar runs to the {pull >= 0 ? "right" : "left"}: {Math.abs(pull).toFixed(2)} of the {reach} kJ/mol
                  that half of the track stands for.
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-4 max-w-[78ch] text-[14px] leading-relaxed text-ink">
          A bar that reaches the end of its track stands for 3 kJ/mol, in the rows of the ions (Q and D) for 6 kJ/mol. The number compares two attractions of the force field; it is not a measured free energy
          of transfer.
        </p>
      </section>

      {(Object.keys(FAMILIES) as Family[]).map((family) => (
        <section key={family} className="overflow-hidden rounded-xl border border-line">
          <header className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 border-b border-line bg-side px-4 py-2.5">
            <span className="text-[16px] font-semibold" style={{ color: tint(`${family}1`).text }}>
              {family}
            </span>
            <h3 className="text-[16px] font-semibold text-ink">{FAMILIES[family].name}</h3>
            <p className="min-w-0 basis-full text-[14px] text-ink sm:flex-1 sm:basis-0">{FAMILIES[family].words}</p>
          </header>
          {LEVELS.filter((l) => l.family === family).map(row)}
        </section>
      ))}

      <section className="overflow-hidden rounded-xl border border-line">
        <header className="border-b border-line bg-side px-4 py-2.5">
          <h3 className="text-[16px] font-semibold text-ink">Labels</h3>
          <p className="text-[14px] text-ink">Small letters after the level. They change how the bead is held by a few kinds of neighbour, not its level.</p>
        </header>
        <dl className="divide-y divide-line">
          {LABELS.map((l) => (
            <div key={l.letter} className="flex gap-3 px-4 py-2.5">
              <dt className="w-8 shrink-0 text-[16px] font-semibold text-ink">{l.letter}</dt>
              <dd className="text-[14px] leading-relaxed text-ink">
                <span className="font-semibold">{l.name}.</span> {l.words}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="max-w-[78ch] text-[13.5px] leading-relaxed text-muted">
        The numbers are read off the interaction table of martini_v3.0.0.itp; the groups named for a level are the ones its published beads are made of. The count of beads in a row is taken over the 345
        published models in Barback.
      </p>
    </div>
  );
}
