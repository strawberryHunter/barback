/**
 * Martini 3 bead types, for reference: what each part of a name means, the sizes, one published model as an example,
 * all levels on one line from oil to water, every level with published groups, and the labels.
 */
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import account from "../data/provenance.json";
import { familyColour } from "../lib/colours";
import { publishedModels, type Provenance } from "../lib/provenance";
import type { Example } from "../lib/examples";
import {
  barOn,
  barReach,
  explainType,
  FAMILIES,
  heldMore,
  LABELS,
  ladderMarks,
  LANES,
  LEVELS,
  nameParts,
  pullOf,
  signed,
  SIZES,
  type Family,
  type Level,
  type NamePart,
} from "../lib/guide";
import { askExamples, askSketches } from "../worker/client";
import type { Sketch } from "../worker/protocol";
import { Numbered } from "./Figures";
import { BeadThumb, Structure } from "./Structure";
import { cx, FOCUS, LIST, Part, PhoneFold, TABLE } from "./ui";

const WHOLE = "sm:PBZOA";
const OF_SIZE: Record<"R" | "S" | "T", string> = { R: "sol:OCT", S: "sm:CHEX", T: "sm:BENZ" };
const TRY = ["SN4a", "TC5e", "SQ5n", "P1", "SC3", "C1"];
const FAMILY_ORDER: Family[] = ["P", "N", "C", "X", "Q", "D"];
/** px per nm for the circles of the sizes (R 94, S 82, T 68 px) */
const NM = 200;

/** What the level explorer opens with: every level, or on a phone one family, with the others a tap away. */
export function startFamily(phone: boolean): Family | "all" {
  return phone ? FAMILY_ORDER[0] : "all";
}

const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 639.98px)").matches;

const ROLE: Record<NamePart["role"], string> = {
  size: "Size",
  family: "Family",
  level: "Level",
  label: "Label",
};

const drawn = (s: Sketch) => ({
  chem: s.chem,
  name: s.name,
  xyz: [],
  flat: s.flat,
  beads: s.beads.map((b) => ({ ...b, shared: [], charge: 0 })),
});

function Waiting({ className }: { className: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-raised", className)} />;
}

/** One level on a line from oil (left) over "held alike" to water (right): a dot, and a line to it from the middle. */
function Meter({ pull, reach, fill, scale = false }: { pull: number; reach: number; fill: string; scale?: boolean }) {
  const { from, width, end } = barOn(pull, reach);
  return (
    <span className={cx("flex items-center gap-2 text-[16px] text-muted", scale && "pb-5")} aria-hidden="true">
      <span className="w-5 shrink-0 text-right">oil</span>
      <span className="relative block h-4 min-w-0 flex-1">
        <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
        <span className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: `${from}%`, width: `${width}%`, background: fill }} />
        <span className="absolute inset-y-0.5 left-1/2 w-px -translate-x-1/2 bg-muted" />
        <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${end}%`, background: fill }} />
        {scale && (
          <>
            <span className="nums absolute left-0 top-full mt-0.5 whitespace-nowrap">{signed(-reach, 0)}</span>
            <span className="nums absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap">0</span>
            <span className="nums absolute right-0 top-full mt-0.5 whitespace-nowrap">{signed(reach, 0)} kJ/mol</span>
          </>
        )}
      </span>
      <span className="w-11 shrink-0">water</span>
    </span>
  );
}

/** All Martini 3 levels plotted along one oil-to-water axis (kJ/mol). */
function PolaritySpectrum({ dark }: { dark: boolean }) {
  const [W, LEFT, RIGHT, FROM, TO] = [920, 28, 28, -1.6, 5.9];
  const x = (v: number) => LEFT + ((v - FROM) / (TO - FROM)) * (W - LEFT - RIGHT);
  const lanes = LANES.map((lane, i) => ({ ...lane, y: 88 + 86 * i, marks: ladderMarks(lane.families) }));
  const H = lanes[lanes.length - 1].y + 84;
  const axis = H - 40;
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full min-w-[920px]"
        role="img"
        aria-label="All levels on one line: from C1, which oil holds 1.33 kJ/mol more than water does, to D, which water holds 5.64 kJ/mol more."
      >
        <line x1={x(0)} x2={x(0)} y1={28} y2={axis} className="stroke-ink/30" strokeWidth={1} strokeDasharray="3 4" />
        <text x={x(0) - 10} y={19} textAnchor="end" fontSize={16} fontWeight={500} className="fill-muted">
          ← oil holds it more
        </text>
        <text x={x(0) + 10} y={19} textAnchor="start" fontSize={16} fontWeight={500} className="fill-muted">
          water holds it more →
        </text>
        {lanes.map((lane) => (
          <g key={lane.name}>
            <text
              x={LEFT}
              y={lane.y - 34}
              fontSize={16}
              fontWeight={600}
              className="fill-muted stroke-paper"
              strokeWidth={10}
              paintOrder="stroke"
              strokeLinejoin="round"
            >
              {lane.name}
            </text>
            <line x1={LEFT} x2={W - RIGHT} y1={lane.y} y2={lane.y} className="stroke-line" strokeWidth={1.5} />
            {lane.marks.map((mark) => {
              const colour = familyColour(`${mark.family}1`);
              return (
                <g key={mark.ids.join()}>
                  <circle cx={x(mark.pull)} cy={lane.y} r={5.5} fill={dark ? colour.fillDark : colour.fill} className="stroke-paper" strokeWidth={1.5} />
                  <text
                    x={x(mark.pull)}
                    y={mark.side === 1 ? lane.y - 13 : lane.y + 24}
                    textAnchor="middle"
                    fontSize={16}
                    fontWeight={700}
                    fill={dark ? colour.textDark : colour.text}
                    className="stroke-paper"
                    strokeWidth={5}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                  >
                    {mark.ids.join(" ")}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
        <line x1={LEFT} x2={W - RIGHT} y1={axis} y2={axis} className="stroke-line" strokeWidth={1} />
        {[-1, 0, 1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={axis} y2={axis + 5} className="stroke-muted" strokeWidth={1} />
            <text x={x(v)} y={axis + 21} textAnchor="middle" fontSize={16} className="nums fill-muted">
              {v === 0 ? "0" : signed(v, 0)}
            </text>
          </g>
        ))}
        <text x={W - RIGHT} y={axis + 36} textAnchor="end" fontSize={16} className="fill-muted">
          kJ/mol (water minus oil)
        </text>
      </svg>
    </div>
  );
}

/** A bead drawn to scale: a circle as wide as its Lennard-Jones sigma, with that length under it. */
function SizeCircle({ letter, sigma }: { letter: "R" | "S" | "T"; sigma: number }) {
  const px = Math.round(sigma * NM);
  return (
    <svg width={96} height={118} className="block" aria-hidden="true">
      <circle cx={px / 2 + 1} cy={95 - px / 2} r={px / 2 - 0.75} className="fill-side stroke-ink" strokeWidth={1.5} />
      <text x={px / 2 + 1} y={101 - px / 2} textAnchor="middle" className="fill-ink font-mono text-[18px] font-semibold">{letter}</text>
      <path d={`M1 103v8M${px + 1} 103v8M1 107H${px + 1}`} className="fill-none stroke-ink" />
    </svg>
  );
}

export function Guide({ counts, dark, beads }: { counts: Record<string, number>; dark: boolean; beads: { type: string; name: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [familyFilter, setFamilyFilter] = useState<Family | "all">(() => startFamily(isPhone()));
  const [examples, setExamples] = useState<Map<string, Example[]>>(new Map());
  const [sketches, setSketches] = useState<Map<string, Sketch>>(new Map());
  const [failed, setFailed] = useState<string | null>(null);
  const [typed, setTyped] = useState("SN4a");

  const keep = (more: readonly Sketch[]) =>
    setSketches((before) => new Map([...before, ...more.map((s) => [s.key, s] as const)]));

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

  const beadsOf = (level: string) =>
    Object.entries(counts)
      .filter(([type]) => explainType(type).level.id === level)
      .reduce((t, [, n]) => t + n, 0);

  const yours = (level: string) => beads.filter((b) => explainType(b.type).level.id === level).map((b) => `${b.name} (${b.type})`);

  const whole = sketches.get(WHOLE);
  const kinds = useMemo(() => {
    if (!whole) return [];
    const seen = new Map<string, number>();
    for (const b of whole.beads) seen.set(b.type, (seen.get(b.type) ?? 0) + 1);
    return [...seen].map(([type, count]) => ({
      type,
      count,
      says: nameParts(type)
        .map((p) => p.name)
        .join(", "),
    }));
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

  const tries = beads.length ? [...new Set(beads.map((b) => b.type))].slice(0, 7) : TRY;
  const visibleLevels = familyFilter === "all" ? LEVELS : LEVELS.filter((l) => l.family === familyFilter);

  const thumbOf = (e: Example, width: number, height: number, bond: number) => {
    const sketch = sketches.get(e.key);
    return sketch ? (
      <BeadThumb chem={sketch.chem} flat={sketch.flat} atoms={e.atoms} type={e.type} dark={dark} width={width} height={height} bond={bond} />
    ) : (
      <div className="animate-pulse bg-raised" style={{ aspectRatio: `${width} / ${height}` }} />
    );
  };

  return (
    <>
      {failed && (
        <p role="alert" className="mb-6 border border-warn px-4 py-2.5 text-[17px] text-warn">
          Could not load guide drawings: {failed}
        </p>
      )}

      <Part id="decoder-heading" title="Reading a type">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-3 text-[17px] text-ink">
            Bead type
            <input
              id="read-type"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              placeholder="SN4a"
              className={cx("h-11 w-32 rounded-md border border-muted bg-paper px-3 font-mono text-[18px] font-semibold text-ink", FOCUS)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-x-1">
            <span className="mr-1 text-[16px] text-muted">{beads.length ? "From your molecule:" : "For example"}</span>
            {tries.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTyped(type)}
                aria-pressed={read.type === type}
                className={cx("min-h-11 border-b-2 px-2 font-mono text-[17px] sm:min-h-9", FOCUS, read.type === type ? "border-accent font-semibold text-ink" : "border-transparent text-accent hover:border-line")}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {read.wrong && (
          <p role="alert" className="mt-4 border border-warn px-3.5 py-2 text-[16px] text-warn">
            {read.wrong}. Try a type like <span className="font-mono font-semibold">SN4a</span> or <span className="font-mono font-semibold">TC5e</span>.
          </p>
        )}

        {!read.type && <p className="mt-4 text-[16px] text-muted">Type a Martini 3 label above, such as SN4a.</p>}

        {read.parts && read.level && (
          <>
            <ol className={cx(LIST, "mt-5")}>
              {read.parts.map((part, k) => {
                const colored = part.role === "family" || part.role === "level";
                return (
                  <li key={`${part.role}-${k}`} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-4 py-2 sm:grid-cols-[3rem_5rem_minmax(0,16rem)_minmax(0,1fr)] sm:items-baseline sm:gap-x-6">
                    <span className="font-mono text-[28px] font-semibold leading-none max-sm:row-span-2" style={{ color: colored ? tint(read.level.id).text : undefined }}>
                      {part.text || <span className="text-[17px] font-normal text-muted">none</span>}
                    </span>
                    <span className="text-muted max-sm:hidden">{ROLE[part.role]}</span>
                    <span className="text-[17px] font-semibold">
                      {part.role !== "level" && <span className="font-normal text-muted sm:hidden">{ROLE[part.role]}: </span>}
                      {part.name}
                    </span>
                    <span className="leading-[1.5] text-muted max-sm:col-start-2">{part.words}</span>
                  </li>
                );
              })}
            </ol>

            <div className="mt-5 grid items-center gap-x-12 gap-y-4 md:grid-cols-[auto_minmax(0,1fr)]">
              <dl className="flex flex-wrap gap-x-8 gap-y-1 text-[16px]">
                {([["Held by water", `${read.level.water.toFixed(2)} kJ/mol`], ["Held by oil (C1)", `${read.level.oil.toFixed(2)} kJ/mol`], ["Difference", `${signed(pullOf(read.level))} kJ/mol`]] as const).map(([name, value]) => (
                  <div key={name}>
                    <dt className="text-muted">{name}</dt>
                    <dd className="nums text-[17px] text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
              <Meter pull={pullOf(read.level)} reach={barReach(read.level.family)} fill={tint(read.level.id).fill} scale />
            </div>
          </>
        )}
      </Part>

      <Part id="sizes-heading" title="Sizes">
        <Numbered label="Figure 1" caption="The three bead sizes, drawn to the scale of their Lennard-Jones σ, each with a published model that is made of them.">
          <ul className="grid gap-x-10 gap-y-7 md:grid-cols-3">
            {SIZES.map((s) => {
              const sketch = sketches.get(OF_SIZE[s.letter]);
              return (
                <li key={s.letter} className="max-sm:grid max-sm:grid-cols-[6rem_minmax(0,1fr)] max-sm:gap-x-4">
                  <SizeCircle letter={s.letter} sigma={s.sigma} />
                  <div className="text-[16px] leading-[1.5]">
                    <h3 className="text-[17px] font-semibold text-ink">{s.name}</h3>
                    <p className="nums text-ink">σ {s.sigma.toFixed(2)} nm, mass {s.mass} u</p>
                    <p className="text-muted">{s.words}</p>
                  </div>
                  <PhoneFold label={sketch ? `Example: ${sketch.name}` : "An example"} className="max-sm:col-span-2 sm:mt-3">
                    {sketch ? (
                      <>
                        <div className="flex h-[150px] max-w-[260px] items-center">
                          <Structure molecule={drawn(sketch)} dark={dark} fontSize={16} />
                        </div>
                        <p className="text-[16px] text-muted">
                          {sketch.name}: {sketch.chem.atoms.length} heavy atoms, {sketch.beads.length} beads
                        </p>
                      </>
                    ) : (
                      <Waiting className="h-[150px] max-w-[260px]" />
                    )}
                  </PhoneFold>
                </li>
              );
            })}
          </ul>
        </Numbered>
      </Part>

      <Part id="worked-heading" title="An example">
        <div className="grid items-center gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <Numbered
            label="Figure 2"
            caption={
              whole
                ? `${whole.name.replace(/^./, (f) => f.toUpperCase())}, a published model: ${whole.chem.atoms.length} heavy atoms in ${whole.beads.length} beads${shared > 0 ? `, with ${shared} ring atoms shared between neighbouring beads` : ""}. The colour is that of the bead type.`
                : "A published Martini 3 mapping shown over its heavy atoms."
            }
          >
            {whole ? <Structure molecule={drawn(whole)} dark={dark} fontSize={17} /> : <Waiting className="h-[200px]" />}
          </Numbered>
          {kinds.length > 0 && (
            <table className={TABLE}>
              <thead>
                <tr className="border-b border-ink">
                  <th scope="col" className="py-2 pr-4 font-semibold">Type</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Beads</th>
                  <th scope="col" className="py-2 pl-2 font-semibold">Reads as</th>
                </tr>
              </thead>
              <tbody>
                {kinds.map(({ type, count, says }) => (
                  <tr key={type} className="align-baseline">
                    <th scope="row" className="py-1.5 pr-4 font-mono font-semibold" style={{ color: tint(type).text }}>{type}</th>
                    <td className="nums py-1.5 pr-4 text-right">{count}</td>
                    <td className="py-1.5 pl-2">{says}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Part>

      <Part id="spectrum-heading" title="From oil to water">
        <PhoneFold label="Show the chart (it scrolls sideways)">
          <Numbered label="Figure 3" caption={`How much more strongly water holds a regular bead than oil (C1) does, for all ${LEVELS.length} levels: the difference of the two well depths in martini_v3.0.0.itp.`}>
            <PolaritySpectrum dark={dark} />
          </Numbered>
        </PhoneFold>
      </Part>

      <Part id="levels-heading" title="All levels">
        <p className="max-w-[78ch] text-[17px] leading-[1.5] text-ink">
          Water minus oil (C1) in kJ/mol<span className="max-sm:hidden">, on a scale of ±3, or ±6 for Q and D</span>. Open a level to see published groups of it.
        </p>
        <div role="tablist" aria-label="Filter levels by family" className="mb-3 mt-3 flex flex-wrap gap-x-5">
          {(["all", ...FAMILY_ORDER] as const).map((fam) => {
            const active = familyFilter === fam;
            return (
              <button
                key={fam}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFamilyFilter(fam)}
                className={cx("inline-flex min-h-11 items-center gap-1.5 border-b-2 text-[16px] sm:min-h-9", FOCUS, active ? "border-accent font-semibold text-ink" : "border-transparent text-accent hover:border-line")}
              >
                {fam === "all" ? "All" : (
                  <>
                    <span className="font-mono font-semibold">{fam}</span> {FAMILIES[fam].name}
                  </>
                )}
              </button>
            );
          })}
        </div>

        <div className={cx(LIST, "divide-y divide-line")}>
          {visibleLevels.map((l: Level) => {
            const pull = pullOf(l);
            const colour = tint(l.id);
            const here = yours(l.id);
            const isOpen = open === l.id;
            const found = examples.get(l.id);
            const count = beadsOf(l.id);
            return (
              <div key={l.id} className="text-ink">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : l.id)}
                  aria-expanded={isOpen}
                  className={cx(
                    "grid w-full gap-x-3 py-2.5 text-left transition-colors max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center sm:grid-cols-[19rem_minmax(0,1fr)_auto] sm:items-center sm:gap-x-8",
                    FOCUS,
                    "hover:bg-side/60",
                  )}
                >
                  <span className="block min-w-0 max-sm:col-start-1">
                    <span className="flex flex-wrap sm:mb-1 items-baseline gap-x-2">
                      <span className="min-w-[2.4rem] font-mono text-[18px] font-semibold" style={{ color: colour.text }}>
                        {l.id}
                      </span>
                      <span className="nums text-[16px] text-ink">{signed(pull)} kJ/mol</span>
                      <span className="hidden text-[16px] text-muted sm:inline">{heldMore(pull)}</span>
                    </span>
                    <span className="block max-sm:hidden">
                      <Meter pull={pull} reach={barReach(l.family)} fill={colour.fill} />
                    </span>
                  </span>

                  <span className="block min-w-0 max-sm:col-start-1">
                    <span className="block text-[17px] leading-snug text-ink">{l.words}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[16px] text-muted">
                      <span>{count ? `${count.toLocaleString("en-US")} published ${count === 1 ? "bead" : "beads"}` : "No published examples"}</span>
                      {here.length > 0 && <span className="font-semibold text-accent">in your molecule</span>}
                    </span>
                  </span>

                  <span className="flex items-center justify-end gap-3 max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
                    {found?.[0] && (
                      <span className="hidden w-[112px] lg:block">
                        {thumbOf(found[0], 110, 62, 22)}
                      </span>
                    )}
                    <ChevronDown className={cx("size-4 shrink-0 text-muted transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                  </span>
                </button>

                {isOpen && (
                  <div className="space-y-3 pb-5 pt-1">
                    {here.length > 0 && <p className="text-[16px] font-medium text-accent">In your molecule: {here.join(", ")}</p>}
                    <p className="nums max-w-[78ch] text-[16px] text-muted">
                      Held by water {l.water.toFixed(2)} kJ/mol, by oil (C1) {l.oil.toFixed(2)} kJ/mol, difference {signed(pull)} kJ/mol.
                    </p>
                    {found &&
                      (found.length > 0 ? (
                        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                          {found.slice(0, 10).map((e) => (
                            <figure key={`${e.type}-${e.key}-${e.atoms.join()}`} className="min-w-0">
                              {thumbOf(e, 184, 110, 26)}
                              <figcaption className="mt-1 text-[16px] leading-snug text-ink">
                                <span className="flex items-baseline justify-between gap-1">
                                  <span className="font-mono font-semibold" style={{ color: tint(e.type).text }}>
                                    {e.type}
                                  </span>
                                  {e.molecules > 1 && <span className="nums text-[16px] text-muted">{e.molecules} models</span>}
                                </span>
                                <span className="block truncate text-muted" title={e.name || e.id}>
                                  {e.name || e.id}
                                </span>
                              </figcaption>
                            </figure>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[16px] text-muted">No published model in the library contains this level.</p>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Part>

      <Part id="labels-heading" title="Labels">
        <p className="mb-4 max-w-[78ch] text-[17px] leading-[1.5] text-ink">A small letter at the end changes single interactions; the level stays as it is.</p>
        <ul className={cx(LIST, "divide-y divide-line sm:divide-y-0")}>
          {LABELS.map((l) => (
            <li key={l.letter} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 sm:items-baseline sm:py-1.5">
              <span className="font-mono text-[18px] font-semibold max-sm:mt-2.5">{l.letter}</span>
              <PhoneFold label={l.name} inner="sm:grid sm:grid-cols-[17rem_minmax(0,1fr)] sm:items-baseline sm:gap-x-6">
                <h3 className="font-semibold max-sm:hidden">{l.name}</h3>
                <p className="leading-[1.5] text-muted max-sm:pb-2">{l.words}</p>
              </PhoneFold>
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-[78ch] text-[16px] leading-[1.5] text-muted">
          Well depths are read from martini_v3.0.0.itp; beads are counted across the {publishedModels((account as Provenance).data)} published models in Barback.
        </p>
      </Part>
    </>
  );
}
