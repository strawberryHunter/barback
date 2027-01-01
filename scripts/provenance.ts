/**
 * Writes src/data/provenance.json: which data Barback learned from, which trained models ship and how they test,
 * read from the shipped files themselves (src/lib/provenance.ts). Run it after any of them changes:
 *
 *   npx vite-node scripts/provenance.ts -- write
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { gather, type Provenance, type Shipped } from "../src/lib/provenance";

const ROOT = new URL("../", import.meta.url);
export const FILE = new URL("src/data/provenance.json", ROOT);

function read<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(path, ROOT), "utf8")) as T;
}

function kB(path: string): number {
  return Math.round(statSync(new URL(path, ROOT)).size / 1024);
}

/** The account as the files of the repository stand now. */
export function current(): Provenance {
  const summary = (kind: string) => read<{ summary: Record<string, number> }>(`validation/benchmark-${kind}.json`).summary;
  return gather({
    library: read<Shipped["library"]>("src/data/library.json"),
    typenet: read<Shipped["typenet"]>("src/data/typenet.json"),
    typetrees: read<Shipped["typetrees"]>("src/data/typetrees.json"),
    mapnet: read<Shipped["mapnet"]>("src/data/mapnet.json"),
    split: read<Shipped["split"]>("validation/mapping-split.json"),
    logp: read<Shipped["logp"]>("src/data/logp.json"),
    benchmark: { random: summary("random"), similar: summary("similar"), external: summary("external") },
    similarRows: read<{ rows: Shipped["similarRows"] }>("validation/benchmark-similar.json").rows,
    comparison: read<Shipped["comparison"]>("validation/model-comparison.json"),
    automartini: read<Shipped["automartini"]>("validation/automartini.json"),
    sasa: read<{ summary: Shipped["sasa"] }>("validation/sasa.json").summary,
    backmap: read<{ molecules: Shipped["backmap"] }>("validation/backmap.json").molecules,
    measured: read<Shipped["measured"]>("validation/logp.json"),
    timing: read<Shipped["timing"]>("validation/timing.json"),
    made: read<Shipped["made"]>("validation/made.json"),
    bonded: read<{ molecules: Shipped["bonded"] }>("validation/bonded.json").molecules,
    backward: read<Shipped["backward"]>("validation/backward.json"),
    kB: { library: kB("src/data/library.json"), typenet: kB("src/data/typenet.json"), typetrees: kB("src/data/typetrees.json"), mapnet: kB("src/data/mapnet.json"), logp: kB("src/data/logp.json") },
  });
}

/** The text of the file for an account. */
export function text(account: Provenance): string {
  return `${JSON.stringify(account, null, 1)}\n`;
}

// only on the word `write`, as scripts/benchmark.ts does: a test that imports this file writes nothing
if (process.argv.slice(2).filter((a) => a !== "--")[0] === "write") {
  const account = current();
  writeFileSync(FILE, text(account));
  console.log(`${FILE.pathname}: ${account.models.length} trained models, ${account.data.length} data sets (${account.data.filter((d) => d.state === "in the models").length} in the models), ${account.comparison.rows.length} kinds of model compared`);
}
