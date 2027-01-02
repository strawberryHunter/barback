/**
 * Auto-MartiniM3 and Barback against the published models, on the same molecules.
 *
 *   python scripts/run_automartini.py <python of an environment with auto_martiniM3> src/data/library.json runs
 *   npx vite-node scripts/compare_automartini.ts -- runs
 *   npx vite-node scripts/compare_automartini.ts -- runs external molecules.json
 *
 * Auto-MartiniM3 (GPL-2.0, github.com/Martini-Force-Field-Initiative/Automartini_M3) is run as a program from the
 * SMILES of every library molecule of at most 25 heavy atoms, the limit it states; nothing of it is in this
 * repository and only the files it writes are read. Barback's rows are those of validation/benchmark-*.json, where
 * each molecule was left out of everything Barback learned from. Agreement with the published model is what is
 * counted, for both; it is not a measure of how well either model would simulate. Writes validation/automartini.json.
 *
 * With `external`, the molecules are those of another data set (the format of scripts/benchmark.ts external), which
 * Barback has in none of its models: its rows are those of validation/benchmark-external.json, and the result is
 * written as `unseen` into the same file. The runs are those of run_automartini.py on that list of molecules.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pairTiles, sameMapping } from "../src/lib/compare";
import { library, type LibraryMolecule } from "../src/lib/library";
import { perceive } from "../src/lib/perceive";
import { publishedTiles, teachesMapping } from "../src/lib/mapping";
import type { Tile } from "../src/lib/tiles";
import { isomorphism, neighbours, type Bond } from "../src/lib/graph";
import { interval } from "./interval";

const ARGS = process.argv.slice(2).filter((a) => a !== "--");
const RUN = ARGS[0];
const EXTERNAL = ARGS[1] === "external" ? ARGS[2] : null;
if (ARGS[1] && !EXTERNAL) throw new Error("after the folder of the runs comes nothing, or: external <file of the molecules>");
if (!RUN) throw new Error("say which folder holds the runs: npx vite-node scripts/compare_automartini.ts -- runs");
// Auto-MartiniM3 numbers the atoms in the order of the SMILES; the library has its own order. RDKit read every SMILES,
// and the two graphs are laid on each other here.
const GRAPHS = JSON.parse(readFileSync(`${RUN}/smiles_graphs.json`, "utf8")) as Record<string, { el: string[]; h: number[]; bonds: Bond[] }>;
let unmatched = 0;

const lib = library();
/** The molecules that were run, in the order of the folders: `key` names the row of Barback, `id` is what the run wrote down. */
const molecules: { key: string; id: string; m: LibraryMolecule }[] = EXTERNAL
  ? (JSON.parse(readFileSync(EXTERNAL, "utf8")) as { molecules: { id: string; name: string; atoms: [string, number][]; bonds: [number, number][]; beads: [string, number[]][] }[] }).molecules.map((x) => ({
      key: x.name,
      id: x.id,
      m: { ...lib[0], id: x.name, name: x.name, chem: perceive({ atoms: x.atoms.map(([el, nH]) => ({ el, nH })), bonds: x.bonds }), beads: x.beads.map(([type, atoms]) => ({ type, atoms, w0: [], h0: [], centreOf: [] })) } as LibraryMolecule,
    }))
  : lib.map((m) => ({ key: `${m.src}:${m.id}`, id: m.id, m }));
interface Row { id: string; beads: number; found: number; both: number; same: boolean }
const theirs = new Map<string, Row>();
const failed = new Map<string, string>();
let odd = 0;
molecules.forEach(({ key, id: ran, m }, i) => {
  // as in the table of scripts/benchmark.ts: only data sets that the mapping model learns from
  if (!EXTERNAL && !teachesMapping(m)) return;
  const dir = `${RUN}/${String(i).padStart(3, "0")}`;
  if (!existsSync(`${dir}/status.json`)) return;
  const status = JSON.parse(readFileSync(`${dir}/status.json`, "utf8")) as { id: string; state: string };
  if (status.id !== ran) throw new Error(`folder ${dir} holds ${status.id}, the list of molecules has ${ran} there`);
  const id = key;
  if (status.state !== "ok") return void failed.set(id, status.state);
  const g = GRAPHS[i];
  const libNbr = neighbours(m.chem.atoms.length, m.chem.bonds);
  const order =
    g &&
    (isomorphism(g.el.map((e, k) => `${e}${g.h[k]}`), neighbours(g.el.length, g.bonds), m.chem.atoms.map((a) => `${a.el}${a.nH}`), libNbr) ??
      isomorphism(g.el, neighbours(g.el.length, g.bonds), m.chem.atoms.map((a) => a.el), libNbr));
  if (!order) {
    unmatched++;
    return void failed.set(id, "atoms not matched");
  }
  const made: { type: string; atoms: number[] }[] = [];
  let inAtoms = false;
  for (const line of readFileSync(`${dir}/M${String(i).padStart(3, "0")}.itp`, "utf8").split("\n")) {
    if (/^\s*\[/.test(line)) inAtoms = /\[\s*atoms\s*\]/.test(line);
    else if (inAtoms && /;\s*atoms:/.test(line)) {
      const atoms = [...line.split("atoms:")[1].matchAll(/([A-Za-z]+)(\d+)/g)].map((x) => {
        const at = order[Number(x[2])];
        if (m.chem.atoms[at]?.el.toLowerCase() !== x[1].toLowerCase()) odd++;
        return at;
      });
      made.push({ type: line.trim().split(/\s+/)[1], atoms: atoms.sort((a, b) => a - b) });
    }
  }
  const count = new Map<number, number>();
  for (const b of made) for (const a of b.atoms) count.set(a, (count.get(a) ?? 0) + 1);
  const tiles: Tile[] = made.map((b) => ({ atoms: b.atoms, shared: b.atoms.filter((a) => count.get(a)! > 1) }));
  const official = publishedTiles(m);
  const types = m.beads.filter((b) => b.atoms.length).map((b) => b.type);
  // paired as scripts/benchmark.ts pairs Barback's beads
  const partner = pairTiles(m.chem, official, tiles, (k, j) => made[j].type === types[k]);
  const found = partner.filter((j) => j >= 0).length;
  const both = partner.filter((j, k) => j >= 0 && made[j].type === types[k]).length;
  theirs.set(id, { id, beads: official.length, found, both, same: sameMapping(m.chem, official, tiles) });
});
console.log(`Auto-MartiniM3: a model for ${theirs.size} molecules, none for ${failed.size} (${[...new Set(failed.values())].map((s) => `${s} ${[...failed.values()].filter((x) => x === s).length}`).join(", ")}); atoms whose element does not match: ${odd}; molecules whose atoms could not be matched: ${unmatched}`);

const pct = (n: number, of: number) => (of ? Math.round((1000 * n) / of) / 10 : NaN);
const out: Record<string, unknown> = {};
for (const kind of EXTERNAL ? ["external"] : ["random", "similar"]) {
  const rows = (JSON.parse(readFileSync(new URL(`../validation/benchmark-${kind}.json`, import.meta.url), "utf8")) as { rows: { id: string; beads: number; foundBeads: number; bothRight: number; sameMapping: boolean }[] }).rows;
  const ours = new Map(rows.map((r) => [r.id, { id: r.id, beads: r.beads, found: r.foundBeads, both: r.bothRight, same: r.sameMapping } as Row]));
  const tell = (label: string, ids: string[], auto: (id: string) => Row) => {
    const sum = (rowOf: (id: string) => Row, f: (r: Row) => number) => ids.reduce((t, id) => t + f(rowOf(id)), 0);
    const line = (name: string, rowOf: (id: string) => Row) => {
      const beads = sum(rowOf, (r) => r.beads);
      const r = { "same mapping, % of molecules": pct(sum(rowOf, (x) => (x.same ? 1 : 0)), ids.length), "published beads found, %": pct(sum(rowOf, (x) => x.found), beads), "atoms and type both right, % of beads": pct(sum(rowOf, (x) => x.both), beads), "right type among the beads found, %": pct(sum(rowOf, (x) => x.both), sum(rowOf, (x) => x.found)) };
      console.log(`  ${name.padEnd(34)} same mapping ${String(r["same mapping, % of molecules"]).padStart(5)} %   beads found ${String(r["published beads found, %"]).padStart(5)} %   atoms + type ${String(r["atoms and type both right, % of beads"]).padStart(5)} %   type of found beads ${String(r["right type among the beads found, %"]).padStart(5)} %`);
      return r;
    };
    // the 95 % intervals of the two measures that the page shows, by resampling molecules
    const intervals = (rowOf: (id: string) => Row) => {
      const of = (f: (r: Row) => { right: number; of: number }) => {
        const { low, high } = interval(ids.map((id) => f(rowOf(id))));
        return [low, high];
      };
      return { "same mapping, % of molecules": of((r) => ({ right: r.same ? 1 : 0, of: 1 })), "atoms and type both right, % of beads": of((r) => ({ right: r.both, of: r.beads })) };
    };
    console.log(`${label}: ${ids.length} molecules, ${sum((id) => ours.get(id)!, (r) => r.beads)} published beads`);
    return { molecules: ids.length, "Auto-MartiniM3": line("Auto-MartiniM3", auto), [EXTERNAL ? "Barback, data set in none of its models" : `Barback, molecule left out (${kind} folds)`]: line(EXTERNAL ? "Barback, never seen" : `Barback, left out (${kind} folds)`, (id) => ours.get(id)!), beads: sum((id) => ours.get(id)!, (r) => r.beads), "95 % intervals": { "Auto-MartiniM3": intervals(auto), Barback: intervals((id) => ours.get(id)!) } };
  };
  const both = [...theirs.keys()].filter((id) => ours.has(id));
  const all = [...theirs.keys(), ...failed.keys()].filter((id) => ours.has(id));
  out[kind] = {
    "where Auto-MartiniM3 gave a model": tell(`[${kind}] where Auto-MartiniM3 gave a model`, both, (id) => theirs.get(id)!),
    "all molecules of at most 25 heavy atoms": tell(`[${kind}] all molecules of at most 25 heavy atoms (no model = nothing found)`, all, (id) => theirs.get(id) ?? { id, beads: ours.get(id)!.beads, found: 0, both: 0, same: false }),
  };
}
const FILE = new URL("../validation/automartini.json", import.meta.url);
const runs = { model: theirs.size, "no model": failed.size, why: Object.fromEntries([...new Set(failed.values())].map((s) => [s, [...failed.values()].filter((x) => x === s).length])) };
const before = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Record<string, unknown>) : {};
// the two kinds of run are written by two calls: each keeps what the other one wrote
const whole = EXTERNAL ? { ...before, unseen: { runs, ...(out.external as object) } } : { runs, ...out, ...(before.unseen ? { unseen: before.unseen } : {}) };
writeFileSync(FILE, `${JSON.stringify(whole, null, 1)}\n`);
