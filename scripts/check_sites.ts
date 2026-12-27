/**
 * Which beads Barback writes as virtual sites, against the published topology of the same molecule.
 *
 *   npx vite-node scripts/check_sites.ts -- --sm <M3-Small-Molecules> [--out validation/virtual-sites.json]
 *
 * The atomistic structures and the topologies both come from the published repository, and the published
 * mapping is used, so what is measured is the rule Barback follows for rings and out-of-plane beads, not the
 * mapping it would have proposed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { analyze } from "../src/lib/analyze";
import { createEngine } from "../src/lib/automap";
import { library } from "../src/lib/library";
import { publishedSites } from "./published_sites";

const args = process.argv.slice(2).filter((a) => a !== "--");
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const root = flag("sm");
if (!root) throw new Error("give --sm <folder of M3-Small-Molecules>");
const out = flag("out") ?? "validation/virtual-sites.json";

const engine = createEngine(library());
const rows: { id: string; published: number[]; ours: number[]; same: boolean }[] = [];
const skipped: { id: string; why: string }[] = [];
for (const m of library()) {
  if (m.src !== "sm" || !m.file) continue;
  const topology = join(root, m.file);
  const structure = join(root, "models/AA/oplsaa-LigParGen", `${m.id}_LigParGen.pdb`);
  if (!existsSync(topology) || !existsSync(structure)) {
    skipped.push({ id: m.id, why: "the published topology or structure is not in that folder" });
    continue;
  }
  const published = publishedSites(readFileSync(topology, "utf8"), m.id);
  if (!published) {
    skipped.push({ id: m.id, why: "the topology holds no moleculetype of that name" });
    continue;
  }
  const analysis = analyze(readFileSync(structure, "utf8"), `${m.id}.pdb`, { engine, points: 120 });
  const result = analysis.molecules[0];
  if (!result || result.origin !== "published") {
    skipped.push({ id: m.id, why: "the structure was not recognised as the published molecule" });
    continue;
  }
  if (published.beads !== result.beads.length) {
    skipped.push({ id: m.id, why: `the published topology has ${published.beads} beads, Barback ${result.beads.length}` });
    continue;
  }
  const ours = result.sites.map((s) => s.bead + 1).sort((a, b) => a - b);
  rows.push({ id: m.id, published: published.sites, ours, same: `${published.sites}` === `${ours}` });
}

const withSites = rows.filter((r) => r.published.length && r.same).length;
const withNone = rows.filter((r) => !r.published.length && !r.ours.length).length;
const differ = rows.filter((r) => !r.same);
console.log(`${rows.length} molecules compared, ${skipped.length} skipped`);
console.log(`  virtual sites exactly as published: ${withSites + withNone} (${withSites} that have them, ${withNone} that have none)`);
console.log(`  different: ${differ.length}`);
for (const r of differ) console.log(`    ${r.id}: published ${r.published.join(" ") || "none"}, Barback ${r.ours.join(" ") || "none"}`);
for (const s of skipped) console.log(`    skipped ${s.id}: ${s.why}`);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  JSON.stringify(
    {
      note: "beads written as virtual sites, Barback against the published topology of the same molecule, using the published mapping",
      summary: { compared: rows.length, same: withSites + withNone, sameWithSites: withSites, sameWithNone: withNone, different: differ.length, skipped: skipped.length },
      different: differ,
      skipped,
    },
    null,
    1,
  ) + "\n",
);
console.log(`wrote ${out}`);
