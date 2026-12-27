/** The molecule as a drawing: the atoms and bonds of the file, with every bead laid over its atoms. */
import { useMemo } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { closest, fit, project, springLayout, type Point } from "../lib/layout";
import { splitType } from "../lib/typing";
import type { ChartTheme } from "../theme";
import { cx } from "./ui";

/** A colour for each family of bead types, from the figure colours of the page. */
export function familyColour(type: string, theme: ChartTheme): string {
  const family = splitType(type).family;
  const index = { P: 0, N: 2, C: 3, X: 6, Q: 7, D: 4 }[family as "P"] ?? 1;
  return theme.series[index % theme.series.length];
}

const ELEMENT_COLOUR: Record<string, string> = { C: "#5b6273", N: "#2f6fd0", O: "#d2412f", S: "#c9a227", P: "#d4761f", F: "#2aa36b", Cl: "#36a05a", Br: "#9a5b2d", I: "#7b48b5" };

export function Structure({ molecule, theme, selected, onSelect, size = 760 }: { molecule: MoleculeResult; theme: ChartTheme; selected: number | null; onSelect: (k: number | null) => void; size?: number }) {
  const { points, radius, height } = useMemo(() => {
    const flat = molecule.xyz.length === molecule.chem.atoms.length ? project(molecule.xyz) : springLayout(molecule.chem);
    // a box with the shape of the molecule, so that no space is wasted around it
    const wide = Math.max(...flat.map((q) => q[0])) - Math.min(...flat.map((q) => q[0]));
    const tall = Math.max(...flat.map((q) => q[1])) - Math.min(...flat.map((q) => q[1]));
    const box = Math.round(size * Math.min(0.85, Math.max(0.42, (tall + 1e-6) / (wide + 1e-6))));
    const p = fit(flat, size, box, 44);
    return { points: p, radius: Math.max(6, Math.min(14, closest(p) / 2.4)), height: box };
  }, [molecule, size]);

  const beadAt = (atoms: readonly number[]): Point => [
    atoms.reduce((t, a) => t + points[a][0], 0) / atoms.length,
    atoms.reduce((t, a) => t + points[a][1], 0) / atoms.length,
  ];

  return (
    <svg viewBox={`0 0 ${size} ${height}`} className="mx-auto block max-h-[58vh] w-full select-none" role="img" aria-label={`${molecule.name} with its Martini 3 beads`}>
      <title>{`${molecule.name}: ${molecule.beads.length} beads`}</title>
      {/* the beads: a soft disc over each of their atoms, joined by a thick line */}
      {molecule.beads.map((bead, k) => {
        if (!bead.atoms.length) return null;
        const colour = familyColour(bead.type, theme);
        const on = selected === null || selected === k;
        return (
          <g key={`bead-${k}`} opacity={on ? 1 : 0.25} onClick={() => onSelect(selected === k ? null : k)} className="cursor-pointer">
            {bead.atoms.map((a) => (
              <circle key={a} cx={points[a][0]} cy={points[a][1]} r={radius * (bead.shared.includes(a) ? 1.5 : 1.95)} fill={colour} opacity={bead.shared.includes(a) ? 0.16 : 0.26} />
            ))}
            {bead.atoms.flatMap((a, i) =>
              bead.atoms.slice(i + 1).map((b) => (
                <line key={`${a}-${b}`} x1={points[a][0]} y1={points[a][1]} x2={points[b][0]} y2={points[b][1]} stroke={colour} strokeWidth={radius * 3.7} strokeLinecap="round" opacity={0.2} />
              )),
            )}
          </g>
        );
      })}
      {/* the molecule itself */}
      {molecule.chem.bonds.map(([i, j], k) => (
        <line key={`bond-${k}`} x1={points[i][0]} y1={points[i][1]} x2={points[j][0]} y2={points[j][1]} stroke={theme.ink} strokeOpacity={0.55} strokeWidth={molecule.chem.order[k] > 1 ? 3.4 : 2} strokeLinecap="round" />
      ))}
      {molecule.chem.atoms.map((atom, i) => (
        <g key={`atom-${i}`}>
          <circle cx={points[i][0]} cy={points[i][1]} r={radius} fill={theme.surface} stroke={ELEMENT_COLOUR[atom.el] ?? theme.muted} strokeWidth={1.6} />
          {atom.el !== "C" && (
            <text x={points[i][0]} y={points[i][1] + radius * 0.37} textAnchor="middle" fontSize={radius * 1.15} fill={ELEMENT_COLOUR[atom.el] ?? theme.ink} fontWeight={600}>
              {atom.el}
            </text>
          )}
        </g>
      ))}
      {/* the name of each bead, at its centre */}
      {molecule.beads.map((bead, k) => {
        const where = bead.atoms.length ? beadAt(bead.atoms) : bead.centreOf?.length ? beadAt(bead.centreOf.flatMap((i) => molecule.beads[i].atoms)) : null;
        if (!where) return null;
        return (
          <g key={`label-${k}`} opacity={selected === null || selected === k ? 1 : 0.3} onClick={() => onSelect(selected === k ? null : k)} className={cx("cursor-pointer")}>
            <text x={where[0]} y={where[1] + 5} textAnchor="middle" fontSize={16} fontWeight={700} stroke={theme.surface} strokeWidth={4} strokeLinejoin="round" opacity={0.95}>
              {bead.type}
            </text>
            <text x={where[0]} y={where[1] + 5} textAnchor="middle" fontSize={16} fontWeight={700} fill={familyColour(bead.type, theme)}>
              {bead.type}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
