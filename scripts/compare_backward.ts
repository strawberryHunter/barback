/**
 * Barback's way back beside Backward (Wassenaar et al., J. Chem. Theory Comput. 2014, 10, 676) on the same test
 * molecules, the same beads and the same atom-to-bead map. Three steps:
 *
 *   npx vite-node scripts/compare_backward.ts -- export <work folder>     the beads and the maps for Backward
 *   python scripts/run_backward.py ...                                     Backward and its relaxation, see there
 *   npx vite-node scripts/compare_backward.ts -- read <work folder>       the checks; writes validation/backward.json
 *
 * Backward is not part of this repository (GPL-2) and nothing of it is copied: it is run as it is published.
 * Lengths are nm.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { load, NAMES } from "../validation/backmap/molecules";
import { atomName, backwardMap, beadGro, codeOf, readGro, tally, type Tally } from "../validation/backmap/others";
import { compare } from "../validation/backmap/truth";

/** The name the maps give to the atoms they lead to. Backward takes only names it knows, and "amber" is its name for all-atom models. */
const TARGET = "amber";
const [mode, work] = process.argv.slice(2).filter((a) => a !== "--");
if ((mode !== "export" && mode !== "read") || !work) throw new Error("usage: npx vite-node scripts/compare_backward.ts -- export|read <work folder>");

const round = (v: number, digits = 4) => Number(v.toFixed(digits));

if (mode === "export") {
  NAMES.forEach((name, k) => {
    const kind = load(name);
    const code = codeOf(name, k);
    mkdirSync(`${work}/${name}`, { recursive: true });
    writeFileSync(`${work}/${name}/${code}.${TARGET}.map`, backwardMap(kind, code, TARGET));
    writeFileSync(`${work}/${name}/code.txt`, `${code}\n`);
    kind.answers.forEach((answer, s) => {
      mkdirSync(`${work}/${name}/shape${s + 1}`, { recursive: true });
      writeFileSync(`${work}/${name}/shape${s + 1}/cg.gro`, beadGro(kind, code, answer));
    });
    console.log(`${name.padEnd(21)} ${code}  ${String(kind.beads.length).padStart(3)} beads, ${String(kind.molecule.atoms.length).padStart(4)} atoms, ${kind.answers.length} shapes`);
  });
} else {
  const about = JSON.parse(readFileSync(`${work}/run.json`, "utf8")) as { tool: string; version: string; relaxation: string; forcefield: string; gromacs: string; seconds: Record<string, number>; retries: Record<string, number>; tries: number };
  if (!about.retries || !Number.isInteger(about.tries)) throw new Error(`${work}/run.json does not say how often a run was tried again: run scripts/run_backward.py once more`);
  const rows: (Tally & { asked: number; retries: number; seconds: number | null; projected: Pick<Tally, "off" | "bond" | "hands" | "doubles" | "threaded"> | null })[] = [];
  const ours: Tally[] = [];
  console.log("molecule              runs  off the answer (nm)  largest bond error (nm)  wrong hands  wrong double bonds  through a ring");
  for (const name of NAMES) {
    const kind = load(name);
    const done: { answer: Float64Array; atoms: Float64Array; raw: Float64Array | null }[] = [];
    kind.answers.forEach((answer, s) => {
      const file = `${work}/${name}/shape${s + 1}/aa.gro`;
      if (!existsSync(file)) return;
      const { names, positions } = readGro(readFileSync(file, "utf8"));
      // the atoms must come back in the order of the molecule, or every check below would compare the wrong atoms
      const wanted = kind.molecule.atoms.map(({ element }, i) => atomName(element, i));
      const other = names.length === wanted.length ? names.findIndex((n, i) => n !== wanted[i]) : 0;
      if (other >= 0) throw new Error(`${file}: ${names.length} atoms, and atom ${other + 1} is called "${names[other]}" where the molecule has "${wanted[other]}" (${wanted.length} atoms)`);
      const raw = `${work}/${name}/shape${s + 1}/backward.gro`;
      done.push({ answer, atoms: positions, raw: existsSync(raw) ? readGro(readFileSync(raw, "utf8")).positions : null });
    });
    if (!done.length) {
      console.log(`${name.padEnd(21)}    0 of ${kind.answers.length}: Backward gave no atoms`);
      continue;
    }
    const row = tally(name, kind, done.map((d) => d.answer), done.map((d) => d.atoms));
    const raws = done.filter((d) => d.raw);
    const projected = raws.length === done.length ? tally(name, kind, raws.map((d) => d.answer), raws.map((d) => d.raw as Float64Array)) : null;
    rows.push({ ...row, asked: kind.answers.length, retries: about.retries[name] ?? 0, seconds: about.seconds[name] ?? null, projected: projected && { off: projected.off, bond: projected.bond, hands: projected.hands, doubles: projected.doubles, threaded: projected.threaded } });
    const { time: _time, ...mine } = compare(name);
    ours.push(mine);
    for (const [who, r] of [["Backward", row], ["Barback", mine]] as const)
      console.log(`${(who === "Backward" ? name : "").padEnd(13)}${who.padEnd(9)} ${String(r.shapes).padStart(3)}  ${r.off.mean.toFixed(3)}, worst ${r.off.most.toFixed(3)}  ${r.bond.toFixed(3).padStart(23)}  ${`${r.hands.wrong} of ${r.hands.count}`.padStart(11)}  ${`${r.doubles.wrong} of ${r.doubles.count}`.padStart(18)}  ${String(r.threaded).padStart(14)}`);
  }
  const tidy = <T extends Pick<Tally, "off" | "bond">>(r: T) => ({ ...r, off: { mean: round(r.off.mean), most: round(r.off.most) }, bond: round(r.bond) });
  writeFileSync(
    new URL("../validation/backward.json", import.meta.url),
    `${JSON.stringify(
      {
        units: "nm; seconds per shape for the other tool with its relaxation",
        tool: about.tool,
        version: about.version,
        map: "written by one rule for every molecule, in the way of the maps that come with Backward: the beads of Barback's own map, each atom leaning towards the bead beside it, the molecule as one residue; no lines about hands or double bonds, which are written by hand for Backward",
        tries: about.tries,
        runs: { asked: NAMES.reduce((t, name) => t + load(name).answers.length, 0), came: rows.reduce((t, r) => t + r.shapes, 0) },
        relaxation: about.relaxation,
        forcefield: about.forcefield,
        gromacs: about.gromacs,
        molecules: rows.map((r) => ({ ...tidy(r), projected: r.projected && tidy(r.projected), seconds: r.seconds === null ? null : round(r.seconds, 1) })),
        barback: ours.map(tidy),
      },
      null,
      1,
    )}\n`,
  );
}
