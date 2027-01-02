/** The molecule as a drawing: the bonds and letters of chemistry, with each bead as a broad stroke over its atoms. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { familyColour, ELEMENT, OTHER_ELEMENT } from "../lib/colours";
import {
  depict,
  thumb,
  type Depiction,
  type Letter,
  type Thumb,
} from "../lib/depict";
import type { Point } from "../lib/layout";
import type { Chem } from "../lib/perceive";
import type { VirtualSite } from "../lib/writers";
import { cx, FOCUS } from "./ui";

const path = (lines: readonly (readonly [Point, Point])[]) =>
  lines
    .map(
      ([a, b]) =>
        `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`,
    )
    .join("");

/** The element, its hydrogens and its charge, each in the place the drawing gave it. */
function Letters({
  letters,
  chem,
  dark,
  opacity,
}: {
  letters: readonly Letter[];
  chem: Pick<Chem, "atoms">;
  dark: boolean;
  opacity?: (atom: number) => number;
}) {
  return (
    <>
      {letters.map((l, k) => (
        <text
          key={k}
          x={l.at[0]}
          y={l.at[1] + 0.35 * l.size}
          textAnchor="middle"
          fontSize={l.size}
          fontWeight={600}
          opacity={opacity?.(l.atom) ?? 1}
          fill={
            ELEMENT[chem.atoms[l.atom].el] ?? (dark ? "#b6c2d2" : OTHER_ELEMENT)
          }
        >
          {l.text}
        </text>
      ))}
    </>
  );
}

/** The broad stroke that marks out one bead, with its name written beside it. */
function Bead({
  d,
  type,
  shape,
  label,
  dark,
  state,
  onClick,
  delay,
}: {
  d: Pick<Depiction, "atoms" | "reach" | "fontSize">;
  type: string;
  shape: readonly (readonly [number, number])[];
  label: Point | null;
  dark: boolean;
  state: "on" | "off" | "plain";
  onClick?: () => void;
  /** comes in after this many milliseconds, where the beads appear one after another */
  delay?: number;
}) {
  const colour = familyColour(type);
  const lines = shape.map(([a, b]) => [d.atoms[a], d.atoms[b]] as const);
  const dim = state === "off" ? 0.3 : 1;
  return (
    <g
      className={cx(onClick && "cursor-pointer", delay !== undefined && "bead-in")}
      style={delay === undefined ? undefined : { animationDelay: `${delay}ms` }}
      onClick={onClick}
    >
      {lines.length > 0 && (
        <path
          d={path(lines)}
          fill="none"
          stroke={dark ? colour.fillDark : colour.fill}
          strokeOpacity={(state === "on" ? 0.4 : 0.26) * dim}
          strokeWidth={2 * d.reach}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {label && (
        <text
          x={label[0]}
          y={label[1] + 0.35 * d.fontSize}
          textAnchor="middle"
          fontSize={d.fontSize}
          fontWeight={700}
          opacity={dim}
          fill={dark ? colour.textDark : colour.text}
        >
          {type}
        </text>
      )}
    </g>
  );
}

/** When bead `k` comes in, in milliseconds after the drawing is there. */
export function beadDelay(k: number): number {
  return 350 + 220 * k;
}

/** How wide the drawing really is on the screen, so the letters come out the same size whatever the window. */
export function useWidth(fallback: number): [React.RefObject<HTMLDivElement>, number] {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) =>
      setWidth(Math.max(240, Math.round(entry.contentRect.width))),
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return [box, width];
}

export function Structure({
  molecule,
  dark,
  selected,
  onSelect,
  width: given,
  sites = [],
  fontSize,
  appear = false,
}: {
  molecule: Pick<MoleculeResult, "chem" | "beads" | "xyz" | "name" | "flat">;
  dark: boolean;
  selected?: number | null;
  onSelect?: (k: number | null) => void;
  width?: number;
  sites?: readonly VirtualSite[];
  /** the size of the letters, in the unit of the picture; left out, it follows the width */
  fontSize?: number;
  /** the beads come in one after another: the picture of the first screen */
  appear?: boolean;
}) {
  const [box, measured] = useWidth(given ?? 860);
  const width = given ?? measured;
  // the letters grow with the picture, so a wide screen gives a bigger drawing and not just a longer one
  const d = useMemo(
    () =>
      depict(molecule, width, {
        fontSize: fontSize ?? Math.min(24, Math.max(15, width / 44)),
      }),
    [molecule, width, fontSize],
  );
  const siteOf = new Map(sites.map((s) => [s.bead, s]));
  return (
    <div ref={box}>
      <svg
        viewBox={`0 0 ${d.width} ${d.height}`}
        className="block w-full select-none"
        role="img"
        aria-label={`${molecule.name}: ${molecule.beads.length} Martini 3 beads over its atoms`}
      >
        {molecule.beads.map((bead, k) => (
          <Bead
            key={k}
            d={d}
            type={bead.type}
            shape={d.shapes[k]}
            label={d.labels[k]}
            dark={dark}
            delay={appear ? beadDelay(k) : undefined}
            state={
              selected === null || selected === undefined
                ? "plain"
                : selected === k
                  ? "on"
                  : "off"
            }
            onClick={
              onSelect ? () => onSelect(selected === k ? null : k) : undefined
            }
          />
        ))}
        {/* a bead whose place follows from others: a ring of dashes around its name, and lines to those others */}
        {[...siteOf].map(([k, site]) => {
          const at = d.labels[k] ?? d.centres[k];
          if (!at) return null;
          const colour = dark
            ? familyColour(molecule.beads[k].type).fillDark
            : familyColour(molecule.beads[k].type).fill;
          const from = site.from
            .map((j) => d.centres[j])
            .filter((p): p is Point => !!p);
          return (
            <g
              key={`site-${k}`}
              opacity={
                selected === null || selected === undefined || selected === k
                  ? 0.75
                  : 0.25
              }
            >
              {selected === k &&
                from.map((p, i) => (
                  <line
                    key={i}
                    x1={at[0]}
                    y1={at[1]}
                    x2={p[0]}
                    y2={p[1]}
                    stroke={colour}
                    strokeWidth={1}
                    strokeDasharray="2 3"
                  />
                ))}
              <circle
                cx={at[0]}
                cy={at[1]}
                r={0.86 * d.fontSize}
                fill="none"
                stroke={colour}
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
            </g>
          );
        })}
        <path
          d={path(d.bonds.flat())}
          fill="none"
          stroke={dark ? "#e2e8f0" : "#0f172a"}
          strokeWidth={Math.max(1.1, 0.055 * d.fontSize * 2)}
          strokeLinecap="round"
        />
        <Letters letters={d.letters} chem={molecule.chem} dark={dark} />
      </svg>
    </div>
  );
}

/** One bead in its molecule, small: lines and letters only, with the bead marked. */
export function BeadThumb({
  chem,
  flat,
  atoms,
  type,
  dark,
  width = 116,
  height = 78,
  bond,
  className,
}: {
  chem: Chem;
  flat: readonly Point[];
  atoms: readonly number[];
  /** the type of the bead, which gives its colour; without one the group is only marked */
  type?: string;
  dark: boolean;
  width?: number;
  height?: number;
  /** the length of a bond in the unit of the picture; the letters are a little over half of it */
  bond?: number;
  className?: string;
}) {
  const t: Thumb = useMemo(
    () => thumb(chem, flat, atoms, { width, height, bond }),
    [chem, flat, atoms, width, height, bond],
  );
  const colour = type === undefined ? null : familyColour(type);
  return (
    <svg
      viewBox={`0 0 ${t.width} ${t.height}`}
      className={cx("block", className)}
      aria-hidden="true"
    >
      {t.shape.length > 0 && (
        <path
          d={path(t.shape)}
          fill="none"
          className={colour ? undefined : "stroke-accent"}
          stroke={colour ? (dark ? colour.fillDark : colour.fill) : undefined}
          strokeOpacity={dark ? 0.36 : 0.42}
          strokeWidth={2 * t.reach}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      <path
        d={path(t.bonds)}
        fill="none"
        stroke={dark ? "#e2e8f0" : "#0f172a"}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <Letters letters={t.letters} chem={chem} dark={dark} />
    </svg>
  );
}

/** All of a small molecule with several beads marked, drawn like `BeadThumb`: bonds of one length and letters to read. */
export function CutThumb({
  chem,
  flat,
  beads,
  dark,
  width,
  height,
  bond,
  className,
  title,
}: {
  chem: Chem;
  flat: readonly Point[];
  beads: readonly { atoms: readonly number[]; type: string }[];
  dark: boolean;
  width: number;
  height: number;
  bond: number;
  className?: string;
  title?: string;
}) {
  const drawn = useMemo(
    () => beads.map((b) => thumb(chem, flat, b.atoms, { width, height, bond })),
    [chem, flat, beads, width, height, bond],
  );
  const whole = drawn[0];
  if (!whole) throw new Error("a cut without beads cannot be drawn");
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cx("block", className)}
      role={title ? "img" : "presentation"}
      aria-label={title}
    >
      {drawn.map((t, k) => (
        <path
          key={k}
          d={path(t.shape)}
          fill="none"
          stroke={
            dark
              ? familyColour(beads[k].type).fillDark
              : familyColour(beads[k].type).fill
          }
          strokeOpacity={dark ? 0.36 : 0.42}
          strokeWidth={2 * t.reach}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      <path
        d={path(whole.bonds)}
        fill="none"
        stroke={dark ? "#e2e8f0" : "#0f172a"}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <Letters letters={whole.letters} chem={chem} dark={dark} />
    </svg>
  );
}

/** A whole molecule, small, with every bead in its family colour: the thumbnails of the opened files and of a mapping. */
export function MoleculeThumb({
  molecule,
  dark,
  width = 120,
  height = 76,
  className,
  title,
}: {
  molecule: Pick<MoleculeResult, "chem" | "beads" | "xyz" | "flat">;
  dark: boolean;
  width?: number;
  height?: number;
  className?: string;
  title?: string;
}) {
  const d = useMemo(
    () =>
      depict(molecule, width, {
        low: height / width,
        high: height / width,
        labels: false,
      }),
    [molecule, width, height],
  );
  return (
    <svg
      viewBox={`0 0 ${d.width} ${d.height}`}
      className={cx("block", className)}
      role={title ? "img" : "presentation"}
      aria-label={title}
    >
      {molecule.beads.map((bead, k) =>
        d.shapes[k].length ? (
          <path
            key={k}
            d={path(
              d.shapes[k].map(([a, b]) => [d.atoms[a], d.atoms[b]] as const),
            )}
            fill="none"
            stroke={
              dark
                ? familyColour(bead.type).fillDark
                : familyColour(bead.type).fill
            }
            strokeOpacity={dark ? 0.36 : 0.42}
            strokeWidth={2 * d.reach}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null,
      )}
      <path
        d={path(d.bonds.flat())}
        fill="none"
        stroke={dark ? "#e2e8f0" : "#0f172a"}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <Letters letters={d.letters} chem={molecule.chem} dark={dark} />
    </svg>
  );
}

export { FOCUS };
