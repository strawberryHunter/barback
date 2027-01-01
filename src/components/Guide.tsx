/**
 * Interactive Martini 3 Bead Types Guide:
 * type anatomy decoder, 3D-lit bead sizes to scale, worked mapping example,
 * polarity spectrum chart, family-filtered level explorer, and labels reference grid.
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
import { BeadThumb, Structure } from "./Structure";
import { cx, FOCUS, PhoneFold, Pill } from "./ui";

const WHOLE = "sm:PBZOA";
const OF_SIZE: Record<"R" | "S" | "T", string> = { R: "sol:OCT", S: "sm:CHEX", T: "sm:BENZ" };
const TRY = ["SN4a", "TC5e", "SQ5n", "P1", "SC3", "C1"];
const FAMILY_ORDER: Family[] = ["P", "N", "C", "X", "Q", "D"];
/** px per nm for Lennard-Jones sigma spheres (R=94, S=82, T=68 px) */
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

const SPHERE_TINT: Record<"R" | "S" | "T", { light: [string, string, string]; dark: [string, string, string] }> = {
  R: { light: ["#f1f5f9", "#64748b", "#334155"], dark: ["#cbd5e1", "#475569", "#1e293b"] },
  S: { light: ["#e2e8f0", "#4f6478", "#273647"], dark: ["#b6c5d8", "#3d5268", "#162230"] },
  T: { light: ["#dbe4ee", "#3f5368", "#1f2e3d"], dark: ["#a7b9cf", "#33475c", "#121d29"] },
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

/** Slim polarity bar running from oil (left) over 0 (center) to water (right). */
function Meter({ pull, reach, fill, scale = false }: { pull: number; reach: number; fill: string; scale?: boolean }) {
  const { from, width, end } = barOn(pull, reach);
  return (
    <span className={cx("flex items-center gap-2 text-[16px] text-muted", scale && "pb-5")} aria-hidden="true">
      <span className="w-5 shrink-0 text-right">oil</span>
      <span className="relative block h-4 min-w-0 flex-1">
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-raised" />
        <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ left: `${from}%`, width: `${width}%`, background: fill }} />
        <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ink/35" />
        <span
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper shadow-sm"
          style={{ left: `${end}%`, background: fill }}
        />
        {scale && (
          <>
            <span className="nums absolute left-0 top-full mt-0.5 whitespace-nowrap font-mono text-[16px] text-muted">{signed(-reach, 0)}</span>
            <span className="nums absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap font-mono text-[16px] text-muted">0</span>
            <span className="nums absolute right-0 top-full mt-0.5 whitespace-nowrap font-mono text-[16px] text-muted">{signed(reach, 0)} kJ/mol</span>
          </>
        )}
      </span>
      <span className="w-11 shrink-0 sm:w-8">water</span>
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

/** Studio-rendered 3D glossy CSS sphere scaled accurately to Martini 3 LJ sigma. */
function StudioSphere({ letter, sigma, dark }: { letter: "R" | "S" | "T"; sigma: number; dark: boolean }) {
  const px = Math.round(sigma * NM);
  const [hi, mid, lo] = SPHERE_TINT[letter][dark ? "dark" : "light"];
  return (
    <div className="relative flex h-[116px] flex-col items-center justify-center" aria-hidden="true">
      <div
        className="relative flex items-center justify-center rounded-full"
        style={{
          width: px,
          height: px,
          background: `radial-gradient(circle at 34% 28%, ${hi} 0%, ${mid} 56%, ${lo} 100%)`,
          boxShadow: dark
            ? "inset -6px -8px 16px rgba(0,0,0,0.45), inset 2px 3px 6px rgba(255,255,255,0.22)"
            : "inset -6px -8px 14px rgba(15,23,42,0.25), inset 2px 3px 7px rgba(255,255,255,0.65)",
        }}
      >
        <span
          className="pointer-events-none absolute left-[18%] top-[14%] h-[22%] w-[28%] rounded-full bg-white/45 blur-[1px]"
          style={{ transform: "rotate(-28deg)" }}
        />
        <span className="font-mono text-[20px] font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">{letter}</span>
      </div>
      <span
        className="mt-2 h-2 rounded-full blur-[3px]"
        style={{
          width: Math.round(px * 0.72),
          background: dark ? "rgba(0,0,0,0.5)" : "rgba(15,23,42,0.14)",
        }}
      />
    </div>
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
    <div className="space-y-4 sm:space-y-6">
      {failed && (
        <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[17px] text-warn">
          Could not load guide drawings: {failed}
        </p>
      )}

      {/* 1. Interactive Type Anatomy Decoder */}
      <section aria-labelledby="decoder-heading" className="card rounded-xl border border-line bg-paper p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="decoder-heading" className="font-display text-[28px] font-normal leading-tight text-ink">
              Type decoder
            </h2>
            <p className="mt-0.5 text-[16px] text-muted">Enter any Martini 3 bead type to inspect its size, family, polarity level, and modifiers.</p>
          </div>
          <label className="flex items-center gap-2">
            <span className="sr-only">Martini 3 bead type</span>
            <input
              id="read-type"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              placeholder="SN4a"
              className={cx("h-10 w-32 rounded-lg border border-line bg-side/50 px-3 text-center font-mono text-[16px] font-semibold text-ink focus:bg-paper", FOCUS)}
            />
          </label>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[16px] text-muted">{beads.length ? "From your molecule:" : "Presets:"}</span>
          {tries.map((type) => {
            const c = tint(type);
            const active = read.type === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setTyped(type)}
                aria-pressed={active}
                className={cx(
                  "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[16px] font-semibold transition-colors",
                  FOCUS,
                  active ? "border-ink/40 bg-side text-ink" : "border-line bg-paper text-muted hover:bg-side/60 hover:text-ink",
                )}
              >
                <span className="size-2 rounded-full" style={{ background: c.fill }} aria-hidden="true" />
                {type}
              </button>
            );
          })}
        </div>

        {read.wrong && (
          <p role="alert" className="mt-4 rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-2 text-[16px] text-warn">
            {read.wrong}. Try a type like <span className="font-mono font-semibold">SN4a</span> or <span className="font-mono font-semibold">TC5e</span>.
          </p>
        )}

        {!read.type && <p className="mt-4 text-[16px] text-muted">Type a Martini 3 label above, such as SN4a.</p>}

        {read.parts && read.level && (
          <>
            <ol className="mt-4 grid gap-2 sm:mt-5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
              {read.parts.map((part, k) => {
                const colored = part.role === "family" || part.role === "level";
                const c = tint(read.level.id);
                return (
                  <li
                    key={`${part.role}-${k}`}
                    className="relative overflow-hidden rounded-lg border border-line bg-side/35 p-3 max-sm:grid max-sm:grid-cols-[2.5rem_minmax(0,1fr)] max-sm:gap-x-2 sm:p-4"
                    style={colored ? { borderTopWidth: 2, borderTopColor: c.fill } : undefined}
                  >
                    <p className="text-[16px] font-medium uppercase tracking-wide text-muted max-sm:hidden">{ROLE[part.role]}</p>
                    <div className="flex max-sm:row-span-2 max-sm:items-start sm:mt-2 sm:h-11 sm:items-end">
                      {part.text ? (
                        <span
                          className="font-mono text-[32px] font-semibold leading-none"
                          style={{ color: colored ? c.text : undefined }}
                        >
                          {part.text}
                        </span>
                      ) : (
                        <span className="rounded border border-dashed border-line bg-paper px-2 py-0.5 font-mono text-[16px] text-muted"><span className="max-sm:hidden">implicit </span>R</span>
                      )}
                    </div>
                    <p className="text-[17px] font-semibold text-ink sm:mt-2.5">
                      {part.role !== "level" && <span className="font-normal text-muted sm:hidden">{ROLE[part.role]}: </span>}
                      {part.name}
                    </p>
                    <p className="text-[16px] leading-snug text-muted sm:mt-1 sm:leading-relaxed">{part.words}</p>
                  </li>
                );
              })}
            </ol>

            <div className="mt-4 grid items-center gap-4 rounded-lg border border-line bg-side/40 px-4 py-3 md:grid-cols-[auto_1fr]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[16px]">
                <span className="text-muted">
                  Water <span className="nums font-mono font-semibold text-ink">{read.level.water.toFixed(2)}</span>
                </span>
                <span className="text-muted">
                  Oil (C1) <span className="nums font-mono font-semibold text-ink">{read.level.oil.toFixed(2)}</span>
                </span>
                <span className="text-muted">
                  Net <span className="nums font-mono font-semibold text-ink">{signed(pullOf(read.level))} kJ/mol</span>
                </span>
              </div>
              <Meter pull={pullOf(read.level)} reach={barReach(read.level.family)} fill={tint(read.level.id).fill} scale />
            </div>
          </>
        )}
      </section>

      {/* 2. Bead Sizes to Scale (3D Studio Spheres) */}
      <section aria-labelledby="sizes-heading" className="card rounded-xl border border-line bg-paper p-4 sm:p-6">
        <div className="mb-3 sm:mb-5">
          <h2 id="sizes-heading" className="font-display text-[28px] font-normal leading-tight text-ink">
            Bead sizes
          </h2>
          <p className="mt-0.5 text-[16px] text-muted">Drawn to Lennard-Jones σ scale: 0.47, 0.41, and 0.34 nm.</p>
        </div>

        <div className="grid gap-2 sm:gap-4 md:grid-cols-3">
          {SIZES.map((s) => {
            const sketch = sketches.get(OF_SIZE[s.letter]);
            return (
              <div key={s.letter} className="rounded-xl border border-line bg-paper p-3 max-sm:grid max-sm:grid-cols-[6rem_minmax(0,1fr)] max-sm:gap-x-3 sm:flex sm:flex-col sm:p-4">
                <StudioSphere letter={s.letter} sigma={s.sigma} dark={dark} />
                <div className="sm:mt-1 sm:text-center">
                  <h3 className="text-[18px] font-semibold text-ink">{s.name}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[16px] text-muted sm:mt-1.5 sm:justify-center sm:gap-1.5">
                    <span className="rounded bg-side px-1.5 py-0.5">{s.sigma.toFixed(2)} nm</span>
                    <span className="rounded bg-side px-1.5 py-0.5">{s.mass} u</span>
                    <span className="rounded bg-side px-1.5 py-0.5">~{s.atoms} atoms</span>
                  </div>
                  <p className="mt-1.5 text-[16px] leading-snug text-muted sm:mt-2 sm:leading-relaxed">{s.words}</p>
                </div>
                <PhoneFold label={sketch ? `Example ${sketch.name}: ${sketch.chem.atoms.length} atoms, ${sketch.beads.length} beads` : "An example"} className="max-sm:col-span-2 sm:mt-auto sm:pt-4">
                  <div className="flex min-h-[184px] flex-col items-center justify-center rounded-lg border border-line/70 bg-side/50 p-3">
                    {sketch ? (
                      <>
                        <div className="flex w-full max-w-[230px] flex-1 items-center justify-center">
                          <Structure molecule={drawn(sketch)} dark={dark} fontSize={16} />
                        </div>
                        <p className="mt-1 shrink-0 text-center text-[16px] text-muted">
                          <span className="font-medium text-ink">{sketch.name}</span> · {sketch.chem.atoms.length} atoms → {sketch.beads.length} beads
                        </p>
                      </>
                    ) : (
                      <Waiting className="h-[110px] w-full" />
                    )}
                  </div>
                </PhoneFold>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Worked Example + Full-Width Polarity Spectrum */}
      <section aria-labelledby="worked-heading" className="card rounded-xl border border-line bg-paper p-4 sm:p-6">
        <div className="grid items-center gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="rounded-lg border border-line/70 bg-side/40 p-3">
            {whole ? <Structure molecule={drawn(whole)} dark={dark} fontSize={17} /> : <Waiting className="h-[200px]" />}
          </div>
          <div>
            <h2 id="worked-heading" className="font-display text-[28px] font-normal leading-tight text-ink">
              From atoms to beads
            </h2>
            <p className="mt-1 text-[17px] leading-relaxed text-muted">
              {whole
                ? `${whole.name.replace(/^./, (f) => f.toUpperCase())} maps ${whole.chem.atoms.length} heavy atoms to ${whole.beads.length} beads${shared > 0 ? `, with ${shared} ring atoms shared between adjacent beads` : ""}. Each colour marks one bead type.`
                : "A published Martini 3 mapping shown over its heavy atoms."}
            </p>
            {kinds.length > 0 && (
              <ul className="mt-3 space-y-1.5 sm:mt-4 sm:space-y-2">
                {kinds.map(({ type, count, says }) => (
                  <li key={type} className="flex items-start gap-2.5 rounded-lg border border-line/80 bg-side/35 px-3 py-2 text-[16px]">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: tint(type).fill }} aria-hidden="true" />
                    <div>
                      <span className="font-mono font-semibold" style={{ color: tint(type).text }}>
                        {type}
                      </span>
                      {count > 1 && <span className="ml-1 text-muted">×{count}</span>}
                      <span className="ml-1.5 text-muted">{says}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="spectrum-heading" className="card rounded-xl border border-line bg-paper p-4 sm:p-6">
        <div className="mb-1 sm:mb-4">
          <h2 id="spectrum-heading" className="font-display text-[28px] font-normal leading-tight text-ink">
            Polarity spectrum
          </h2>
          <p className="mt-0.5 text-[16px] text-muted">Interaction depth with water minus oil (C1), read from martini_v3.0.0.itp across all 28 levels.</p>
        </div>
        <PhoneFold label="Show the chart (it scrolls sideways)">
          <div className="rounded-lg border border-line/70 bg-side/25 p-3">
            <PolaritySpectrum dark={dark} />
          </div>
        </PhoneFold>
      </section>

      {/* 4. Unified Interactive Level Explorer */}
      <section aria-labelledby="levels-heading" className="card overflow-hidden rounded-xl border border-line bg-paper">
        <div className="border-b border-line bg-side/50 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="levels-heading" className="font-display text-[28px] font-normal leading-tight text-ink">
                Level explorer
              </h2>
              <p className="mt-0.5 text-[16px] text-muted">
                Water minus oil (C1) attraction in kJ/mol<span className="max-sm:hidden"> (±3 scale; ±6 for Q and D)</span>. Click any row to inspect published chemical groups.
              </p>
            </div>
          </div>

          <div role="tablist" aria-label="Filter levels by family" className="mt-3.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={familyFilter === "all"}
              onClick={() => setFamilyFilter("all")}
              className={cx(
                "inline-flex h-10 items-center gap-1.5 rounded-md border px-2.5 text-[16px] font-medium transition-colors sm:h-8",
                FOCUS,
                familyFilter === "all" ? "border-accent bg-accent text-on-accent" : "border-line bg-paper text-muted hover:bg-raised hover:text-ink",
              )}
            >
              All <span className="nums opacity-70">{LEVELS.length}</span>
            </button>
            {FAMILY_ORDER.map((fam) => {
              const active = familyFilter === fam;
              const fCount = LEVELS.filter((l) => l.family === fam).length;
              return (
                <button
                  key={fam}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFamilyFilter(fam)}
                  className={cx(
                    "inline-flex h-10 items-center gap-1.5 rounded-md border px-2.5 text-[16px] font-medium transition-colors sm:h-8",
                    FOCUS,
                    active ? "border-accent bg-accent text-on-accent" : "border-line bg-paper text-muted hover:bg-raised hover:text-ink",
                  )}
                >
                  <span className="size-2 rounded-full" style={{ background: active ? "currentColor" : tint(`${fam}1`).fill }} aria-hidden="true" />
                  <span className="font-mono font-semibold">{fam}</span>
                  <span>{FAMILIES[fam].name}</span>
                  <span className="nums opacity-65 max-sm:hidden">{fCount}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-line">
          {visibleLevels.map((l: Level) => {
            const pull = pullOf(l);
            const colour = tint(l.id);
            const here = yours(l.id);
            const isOpen = open === l.id;
            const found = examples.get(l.id);
            const count = beadsOf(l.id);
            return (
              <div key={l.id} className={cx(isOpen && "bg-side/45")}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : l.id)}
                  aria-expanded={isOpen}
                  className={cx(
                    "grid w-full gap-x-3 px-4 py-2.5 text-left transition-colors max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center sm:gap-x-6 sm:gap-y-2 sm:px-5 sm:py-3 sm:grid-cols-[19rem_minmax(0,1fr)_auto] sm:items-center",
                    FOCUS,
                    !isOpen && "hover:bg-side/40",
                  )}
                >
                  <span className="block min-w-0 max-sm:col-start-1">
                    <span className="flex flex-wrap sm:mb-1 items-baseline gap-x-2">
                      <span className="min-w-[2.4rem] font-mono text-[18px] font-semibold" style={{ color: colour.text }}>
                        {l.id}
                      </span>
                      <span className="nums font-mono text-[16px] font-semibold text-ink">{signed(pull)} kJ/mol</span>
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
                      {here.length > 0 && <Pill tone="accent">in yours</Pill>}
                    </span>
                  </span>

                  <span className="flex items-center justify-end gap-3 max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
                    {found?.[0] && (
                      <span className="hidden w-[112px] overflow-hidden rounded border border-line bg-paper lg:block">
                        {thumbOf(found[0], 110, 62, 22)}
                      </span>
                    )}
                    <ChevronDown className={cx("size-4 shrink-0 text-muted transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                  </span>
                </button>

                {isOpen && (
                  <div className="space-y-3 border-t border-line/60 px-4 pb-4 sm:px-5 pt-3 text-[17px] leading-relaxed text-ink">
                    {here.length > 0 && <p className="text-[16px] font-medium text-accent">In your molecule: {here.join(", ")}</p>}
                    <p className="max-w-[78ch] text-[16px] text-muted">
                      Attraction to water: <span className="nums font-mono font-medium text-ink">{l.water.toFixed(2)} kJ/mol</span> · Oil (C1):{" "}
                      <span className="nums font-mono font-medium text-ink">{l.oil.toFixed(2)} kJ/mol</span> · Difference:{" "}
                      <span className="nums font-mono font-semibold text-ink">{signed(pull)} kJ/mol</span>.
                    </p>
                    {found &&
                      (found.length > 0 ? (
                        <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                          {found.slice(0, 10).map((e) => (
                            <figure key={`${e.type}-${e.key}-${e.atoms.join()}`} className="overflow-hidden rounded-lg border border-line bg-paper">
                              {thumbOf(e, 184, 110, 26)}
                              <figcaption className="border-t border-line px-2 py-1.5 text-[16px] leading-snug text-ink">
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
      </section>

      {/* 5. Modifier Labels 3-Column Grid */}
      <section aria-labelledby="labels-heading">
        <div className="mb-3">
          <h2 id="labels-heading" className="font-display text-[28px] font-normal leading-tight text-ink">
            Modifier labels
          </h2>
          <p className="mt-0.5 text-[16px] text-muted">Suffix letters refine specific interactions without changing the base polarity level.</p>
        </div>
        <div className="grid max-sm:divide-y max-sm:divide-line max-sm:border max-sm:border-line max-sm:bg-paper sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
          {LABELS.map((l) => (
            <div key={l.letter} className="card flex gap-3 max-sm:px-3 max-sm:py-1 sm:rounded-xl sm:border sm:border-line sm:bg-paper sm:p-4">
              <span className="inline-grid size-8 shrink-0 place-items-center rounded-md border border-line bg-side font-mono text-[18px] max-sm:mt-1.5 font-semibold text-ink">
                {l.letter}
              </span>
              <PhoneFold label={l.name} className="min-w-0 flex-1">
                <h3 className="text-[17px] font-semibold capitalize text-ink max-sm:hidden">{l.name}</h3>
                <p className="text-[16px] leading-relaxed text-muted max-sm:pb-2 sm:mt-1">{l.words}</p>
              </PhoneFold>
            </div>
          ))}
        </div>
      </section>

      <p className="text-[16px] text-muted">
        Interaction depths read from martini_v3.0.0.itp; bead counts taken across the {publishedModels((account as Provenance).data)} published models bundled in Barback.
      </p>
    </div>
  );
}
