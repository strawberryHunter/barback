/**
 * Writes src/data/figures.json: the points of the figures on the first screen, taken from the files in validation/ and
 * from nothing else. Run it when one of those files changes:
 *
 *   npx vite-node scripts/figures.ts -- write
 *
 * Without `write` it does nothing, so that a test can import it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const FILE = fileURLToPath(new URL("../src/data/figures.json", import.meta.url));

/** A share in % with its 95 % interval. */
export interface Estimate {
  value: number;
  low: number;
  high: number;
}
/** A test molecule as one tool put its atoms back: RMSD of the heavy atoms and largest bond error in nm, stereocentres counted and inverted. */
export interface BackPoint {
  off: number;
  bond: number;
  centres: number;
  inverted: number;
}
export interface Figures {
  /** agreement with the published models of a data set that Barback has in none of its models */
  agreement: { tool: string; molecules: number; asked: number; rows: { measure: string; counted: string; n: number; ours: Estimate; theirs: Estimate }[] };
  back: { tool: string; shapes: number; rows: { name: string; ours: BackPoint; theirs: BackPoint }[] };
  /** nm^2: [gmx sasa, Barback] */
  area: { points: number; atomistic: [number, number][]; beads: [number, number][] };
  /** log10 units */
  logp: { name: string; measured: number; estimate: number; simulated: number }[];
}

const read = <T>(file: string) => JSON.parse(readFileSync(new URL(`../validation/${file}`, import.meta.url), "utf8")) as T;
const round = (x: number, places: number) => Number(x.toFixed(places));

/** the measures of Figure 2: the name in validation/automartini.json, and what the figure calls it */
const MEASURES = [
  { key: "same mapping, % of molecules", measure: "Same mapping as published", counted: "molecules" },
  { key: "atoms and type both right, % of beads", measure: "Same atoms and same bead type", counted: "beads" },
] as const;
/** the sphere points that the page itself uses for a surface */
const POINTS = 960;

interface VersusSet {
  molecules: number;
  beads: number;
  "95 % intervals": Record<string, Record<string, [number, number]>>;
  [tool: string]: unknown;
}
interface Tally {
  name: string;
  shapes: number;
  off: { mean: number };
  bond: number;
  hands: { count: number; wrong: number };
}

export function figures(): Figures {
  const unseen = read<{ unseen: Record<string, VersusSet> }>("automartini.json").unseen;
  const answered = unseen["where Auto-MartiniM3 gave a model"];
  const estimate = (tool: string, key: string): Estimate => {
    const line = Object.keys(answered).find((k) => k.startsWith(tool));
    const value = line && (answered[line] as Record<string, number>)[key];
    const span = answered["95 % intervals"][tool]?.[key];
    if (typeof value !== "number" || !span) throw new Error(`validation/automartini.json has no "${key}" with its interval for ${tool}`);
    return { value, low: span[0], high: span[1] };
  };
  const backward = read<{ molecules: Tally[]; barback: Tally[] }>("backward.json");
  const point = (t: Tally): BackPoint => ({ off: t.off.mean, bond: t.bond, centres: t.hands.count, inverted: t.hands.wrong });
  const sasa = read<{ rows: { kind: string; points: number; barback: number; gmx: number }[] }>("sasa.json").rows.filter((r) => r.points === POINTS);
  const areas = (kind: string) => sasa.filter((r) => r.kind === kind).map((r): [number, number] => [round(r.gmx, 4), round(r.barback, 4)]);
  return {
    agreement: {
      tool: "Auto-MartiniM3",
      molecules: answered.molecules,
      asked: unseen["all molecules of at most 25 heavy atoms"].molecules,
      rows: MEASURES.map(({ key, measure, counted }) => ({ measure, counted, n: answered[counted], ours: estimate("Barback", key), theirs: estimate("Auto-MartiniM3", key) })),
    },
    back: {
      tool: "Backward",
      shapes: Math.max(...backward.molecules.map((m) => m.shapes)),
      rows: backward.molecules.map((theirs) => {
        const ours = backward.barback.find((m) => m.name === theirs.name);
        if (!ours) throw new Error(`validation/backward.json has no row of Barback for ${theirs.name}`);
        return { name: theirs.name, ours: point(ours), theirs: point(theirs) };
      }),
    },
    area: { points: POINTS, atomistic: areas("aa"), beads: areas("cg") },
    logp: read<{ molecules: { name: string; logPexp: number; logPcg: number; logPfit: number }[] }>("logp.json").molecules.map((m) => ({ name: m.name, measured: round(m.logPexp, 2), estimate: round(m.logPfit, 2), simulated: round(m.logPcg, 2) })),
  };
}

if (process.argv.includes("write")) {
  const made = figures();
  writeFileSync(FILE, `${JSON.stringify(made)}\n`);
  console.log(`${made.agreement.rows.length} measures on ${made.agreement.molecules} molecules, ${made.back.rows.length} molecules put back, ${made.area.atomistic.length} + ${made.area.beads.length} surfaces, ${made.logp.length} log P values`);
}
