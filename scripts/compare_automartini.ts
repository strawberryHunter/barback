/**
 * Auto-MartiniM3 and Barback against the published models, on the same molecules.
 *
 *   python scripts/run_automartini.py <python of an environment with auto_martiniM3> src/data/library.json runs
 *   npx vite-node scripts/compare_automartini.ts -- runs
 *
 * Auto-MartiniM3 (GPL-2.0, github.com/Martini-Force-Field-Initiative/Automartini_M3) is run as a program from the
 * SMILES of every library molecule of at most 25 heavy atoms, the limit it states; nothing of it is in this
 * repository and only the files it writes are read. Barback's rows are those of validation/benchmark-*.json, where
 * each molecule was left out of everything Barback learned from. Agreement with the published model is what is
 * counted, for both; it is not a measure of how well either model would simulate. Writes validation/automartini.json.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { commonTiles, sameMapping } from "../src/lib/compare";
import { library } from "../src/lib/library";
import { publishedTiles } from "../src/lib/mapping";
import type { Tile } from "../src/lib/tiles";
import { isomorphism, neighbours, type Bond } from "../src/lib/graph";

const RUN = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!RUN) throw new Error("say which folder holds the runs: npx vite-node scripts/compare_automartini.ts -- runs");
// Auto-MartiniM3 numbers the atoms in the order of the SMILES; the library has its own order. RDKit read every SMILES,
// and the two graphs are laid on each other here.
const GRAPHS = JSON.parse(readFileSync(`${RUN}/smiles_graphs.json`, "utf8")) as Record<string, { el: string[]; h: number[]; bonds: Bond[] }>;
let unmatched = 0;

const lib = library();
interface Row { id: string; beads: number; found: number; both: number; same: boolean }
const theirs = new Map<string, Row>();
const failed = new Map<string, string>();
let odd = 0;
lib.forEach((m, i) => {
  const dir = `${RUN}/${String(i).padStart(3, "0")}`;
  if (!existsSync(`${dir}/status.json`)) return;
  const status = JSON.parse(readFileSync(`${dir}/status.json`, "utf8")) as { id: string; state: string };
  if (status.id !== m.id) throw new Error(`folder ${dir} holds ${status.id}, the library has ${m.id} there`);
  const id = `${m.src}:${m.id}`;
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
  let found = 0;
  let both = 0;
  official.forEach((t, k) => {
    const j = tiles.findIndex((x) => commonTiles(m.chem, [t], [x]) === 1);
    if (j < 0) return;
    found++;
    if (made[j].type === types[k]) both++;
  });
  theirs.set(id, { id, beads: official.length, found, both, same: sameMapping(m.chem, official, tiles) });
});
console.log(`Auto-MartiniM3: a model for ${theirs.size} molecules, none for ${failed.size} (${[...new Set(failed.values())].map((s) => `${s} ${[...failed.values()].filter((x) => x === s).length}`).join(", ")}); atoms whose element does not match: ${odd}; molecules whose atoms could not be matched: ${unmatched}`);

const pct = (n: number, of: number) => (of ? Math.round((1000 * n) / of) / 10 : NaN);
const out: Record<string, unknown> = {};
for (const kind of ["random", "similar"]) {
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
    console.log(`${label}: ${ids.length} molecules, ${sum((id) => ours.get(id)!, (r) => r.beads)} published beads`);
    return { molecules: ids.length, "Auto-MartiniM3": line("Auto-MartiniM3", auto), [`Barback, molecule left out (${kind} folds)`]: line(`Barback, left out (${kind} folds)`, (id) => ours.get(id)!) };
  };
  const both = [...theirs.keys()].filter((id) => ours.has(id));
  const all = [...theirs.keys(), ...failed.keys()].filter((id) => ours.has(id));
  out[kind] = {
    "where Auto-MartiniM3 gave a model": tell(`[${kind}] where Auto-MartiniM3 gave a model`, both, (id) => theirs.get(id)!),
    "all molecules of at most 25 heavy atoms": tell(`[${kind}] all molecules of at most 25 heavy atoms (no model = nothing found)`, all, (id) => theirs.get(id) ?? { id, beads: ours.get(id)!.beads, found: 0, both: 0, same: false }),
  };
}
writeFileSync(new URL("../validation/automartini.json", import.meta.url), `${JSON.stringify({ runs: { model: theirs.size, "no model": failed.size, why: Object.fromEntries([...new Set(failed.values())].map((s) => [s, [...failed.values()].filter((x) => x === s).length])) }, ...out }, null, 1)}\n`);
