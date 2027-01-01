/**
 * Writes validation/walk.json: one molecule on its way through the engine, with what every step really gave. The page
 * "How it works" and the first screen draw it. The molecule is aspirin, the example file of the first screen: no
 * published model matches it, so it takes every step. Run it when the engine or one of its models changes:
 *
 *   npx vite-node scripts/walk.ts -- write
 *
 * Without `write` or `print` it does nothing, so that a test can import it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analyze } from "../src/lib/analyze";
import { createEngine, findPublished, rankedMaps, type Engine, type RankedMap } from "../src/lib/automap";
import type { Point } from "../src/lib/layout";
import { library } from "../src/lib/library";
import type { Chem } from "../src/lib/perceive";
import { allTiles, MAX_ATOMS } from "../src/lib/tiles";
import { beadName } from "../src/lib/writers";

export const FILE = fileURLToPath(new URL("../validation/walk.json", import.meta.url));
const INPUT = "aspirin.sdf";

/** how many of the ranked mappings are kept for the figure */
const CUTS = 4;
/** how many types of a bead are kept, the best first */
const TYPES = 3;

export interface WalkBead {
  name: string;
  type: string;
  atoms: number[];
  /** the types that fit best: what the network and the trees say, and the mean of both, as parts of 1 */
  votes: { type: string; network: number; trees: number; mean: number }[];
}

export interface Walk {
  input: string;
  name: string;
  formula: string;
  chem: Chem;
  /** the places of the heavy atoms in the flat drawing, in bond lengths */
  flat: Point[];
  /** published molecules it was compared with, and how many of them it is */
  compared: number;
  matches: number;
  /** groups of atoms that could be one bead, and a few of them: beads of the answer, of its rivals, and one unlikely group */
  groups: number;
  someGroups: number[][];
  /** ways to cover the molecule, and the most probable ones with their probability */
  ways: number;
  cuts: { probability: number; beads: { atoms: number[]; type: string }[] }[];
  beads: WalkBead[];
  /** the files that come out, with the topology in full */
  files: { name: string; lines: number }[];
  itp: string;
}

const round = (x: number) => Math.round(x * 1e4) / 1e4;
const id = (atoms: readonly number[]) => atoms.join(",");

/** A few of the groups: three beads of the best mapping, one of each rival that the better ones lack, and the largest group none of them uses. */
export function pickGroups(maps: readonly Pick<RankedMap, "beads">[], all: readonly { atoms: number[] }[]): number[][] {
  const out = maps[0].beads.filter((b) => b.atoms.length).slice(0, 3).map((b) => b.atoms);
  const seen = new Set(maps[0].beads.map((b) => id(b.atoms)));
  for (const map of maps.slice(1, 3)) {
    const other = map.beads.find((b) => b.atoms.length && !seen.has(id(b.atoms)));
    if (other) out.push(other.atoms);
    for (const b of map.beads) seen.add(id(b.atoms));
  }
  const unused = all.filter((t) => !seen.has(id(t.atoms))).sort((a, b) => b.atoms.length - a.atoms.length)[0];
  return unused ? [...out, unused.atoms] : out;
}

export function walk(engine: Engine = createEngine(library())): Walk {
  const text = readFileSync(fileURLToPath(new URL(`../public/example/${INPUT}`, import.meta.url)), "utf8");
  const m = analyze(text, INPUT, { engine, flat: true }).molecules[0];
  if (!m?.flat || !m.files) throw new Error(`${INPUT} gave no molecule with a drawing and files`);
  const matches = findPublished(m.chem, engine.molecules).length;
  if (matches || m.origin !== "predicted") throw new Error(`${m.name} has a published model now: choose a molecule that has none`);
  const { maps, covers } = rankedMaps(m.chem, engine, CUTS);
  const tiles = allTiles(m.chem, MAX_ATOMS);
  return {
    input: INPUT,
    name: m.name,
    formula: m.formula,
    chem: m.chem,
    flat: m.flat.map(([x, y]): Point => [round(x), round(y)]),
    compared: engine.molecules.length,
    matches,
    groups: tiles.length,
    someGroups: pickGroups(maps, tiles),
    ways: Math.round(covers),
    cuts: maps.map((c) => ({ probability: round(c.probability), beads: c.beads.map(({ atoms, type }) => ({ atoms, type })) })),
    beads: m.beads.map((bead, k) => ({
      name: beadName(bead, k, m.chem),
      type: bead.type,
      atoms: bead.atoms,
      votes: m.detail[k].votes.slice(0, TYPES).map((v) => {
        if (v.byNetwork === null || v.byTrees === null) throw new Error(`the ${v.type} vote for bead ${k + 1} lacks the network or the trees`);
        return { type: v.type, network: round(v.byNetwork), trees: round(v.byTrees), mean: round(v.part) };
      }),
    })),
    files: [
      { name: "aspirin_cg.itp", text: m.files.itp },
      { name: "aspirin_cg.gro", text: m.files.gro },
      { name: "aspirin_mapping.ndx", text: m.files.ndx },
      { name: "aspirin_mapping.map", text: m.files.map },
    ].map((f) => {
      if (!f.text) throw new Error(`no ${f.name} was written`);
      return { name: f.name, lines: f.text.trimEnd().split("\n").length };
    }),
    itp: m.files.itp,
  };
}

export const text = (w: Walk) => `${JSON.stringify(w)}\n`;

const asked = process.argv.slice(2).filter((a) => a !== "--")[0];
if (asked === "write" || asked === "print") {
  const w = walk();
  if (asked === "print") console.log(JSON.stringify(w, null, 1));
  else {
    writeFileSync(FILE, text(w), "utf8");
    console.log(`validation/walk.json: ${w.name}, ${w.chem.atoms.length} heavy atoms, ${w.groups} groups, ${w.ways} ways, ${w.beads.length} beads, best ${(100 * w.cuts[0].probability).toFixed(1)} %`);
  }
}
