/**
 * Writes validation/history.json: what each released version changed, and what the three tests said at that
 * version. The numbers are not typed by hand here: they are read out of the README table of that version's own
 * commit, which the scripts of that version had written. Run it after a release:
 *
 *   npx vite-node scripts/history.ts -- write
 *
 * Without `write` it only prints what it found, so a release can be checked before the file moves.
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../validation/history.json", import.meta.url));

/** One released version: its commit, and what that version changed about the answer. */
const VERSIONS: { version: string; commit: string; changed: string }[] = [
  { version: "0.7.0", commit: "942e30c", changed: "The first measured version: 90 log-linear weights score the ways to cut a molecule, and the bead type is a graph network averaged with the votes of similar published beads." },
  { version: "0.9.0", commit: "a5decbe", changed: "The type became the mean of a graph network and 100 randomized decision trees, and the votes of similar beads became evidence for the reader instead of part of the answer. 18 steroid hormones and 24 amino acids were added for types only: they made the mapping worse, so the mapping does not learn from them." },
  { version: "0.10.0", commit: "aedfc01", changed: "A graph network took over the mapping: it scores every way to cut the molecule into beads, where the 90 weights had scored them before. The settings were chosen on validation molecules, not on the test." },
  { version: "0.11.0", commit: "226cb66", changed: "The mapping network also learns from 3,000 molecules nobody has modelled, built out of the published ones. They have no published answer, so it is only asked to keep the beads of the parent that the change does not touch. The type network was rebuilt with more atom features and several bond shells." },
  { version: "0.12.0", commit: "4e9e856", changed: "Two atoms that share a charge, as in a nitro group, now look the same to the models whatever the order of the file, and all models were trained again. A bond that was missing from the topology, between a group and the virtual site it hangs on, is written." },
];

/** The rows of the README table, in the order they stand there. */
const ROWS: [key: "random" | "similar" | "other", head: RegExp][] = [
  ["random", /^\| random folds/],
  ["similar", /^\| the most similar molecules left out/],
  ["other", /^\| 172 molecules/],
];

/** The two columns this file keeps, by the name the table gives them. */
const COLUMNS = { mapping: "mapping identical", type: "type identical" };

export interface VersionResult {
  version: string;
  commit: string;
  date: string;
  changed: string;
  /** the molecules and beads the numbers of that version were measured over, as its README says */
  over: { molecules: number; beads: number } | null;
  mapping: Record<"random" | "similar" | "other", number>;
  type: Record<"random" | "similar" | "other", number>;
}

const at = (commit: string, file: string) => execSync(`git show ${commit}:${file}`, { encoding: "utf8", maxBuffer: 64e6 });
const cells = (line: string) => line.split("|").slice(1, -1).map((c) => c.trim());

/** The share in one cell, as a number. Throws when the cell is not a share, so a moved column cannot pass. */
function share(text: string, where: string): number {
  const m = text.match(/^([\d.]+)\s*%$/);
  if (!m) throw new Error(`${where}: "${text}" is not a share`);
  const value = Number(m[1]);
  if (!(value >= 0 && value <= 100)) throw new Error(`${where}: ${value} is not between 0 and 100`);
  return value;
}

/** One version's row of the history, read out of the README of its own commit. */
export function readVersion({ version, commit, changed }: (typeof VERSIONS)[number]): VersionResult {
  const lines = at(commit, "README.md").split("\n");
  const head = lines.find((l) => l.startsWith("| |") && l.includes(COLUMNS.mapping));
  if (!head) throw new Error(`${version}: the README holds no table with a "${COLUMNS.mapping}" column`);
  const names = cells(head);
  const where = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, name]) => {
      const i = names.indexOf(name);
      if (i < 0) throw new Error(`${version}: the table has no column "${name}", only ${names.filter(Boolean).join(", ")}`);
      return [key, i];
    }),
  ) as Record<keyof typeof COLUMNS, number>;

  const out = { mapping: {}, type: {} } as Pick<VersionResult, "mapping" | "type">;
  for (const [key, re] of ROWS) {
    const line = lines.find((l) => re.test(l));
    if (!line) throw new Error(`${version}: the table has no row for the ${key} test`);
    const row = cells(line);
    for (const column of ["mapping", "type"] as const) out[column][key] = share(row[where[column]], `${version} ${key} ${column}`);
  }

  const sentence = lines.join("\n").match(/Types are asked for ([\d,]+) beads of ([\d,]+) molecules/);
  const label = cells(lines.find((l) => ROWS[0][1].test(l)) ?? "")[0].match(/\(([\d,]+) molecules, ([\d,]+) beads\)/);
  const count = (text: string) => Number(text.replace(/,/g, ""));
  const over = sentence ? { molecules: count(sentence[2]), beads: count(sentence[1]) } : label ? { molecules: count(label[1]), beads: count(label[2]) } : null;

  const date = execSync(`git show -s --format=%cs ${commit}`, { encoding: "utf8" }).trim();
  return { version, commit, date, changed, over, ...out };
}

export function history(): VersionResult[] {
  return VERSIONS.map(readVersion);
}

// only on the word `write`, as scripts/provenance.ts does: a test that imports this file writes nothing
const asked = process.argv.slice(2).filter((a) => a !== "--")[0];
if (asked === "write" || asked === "print") {
  const rows = history();
  const text = `${JSON.stringify({ read: "the README table of each version's own commit", versions: rows }, null, 1)}\n`;
  if (asked === "print") console.log(text);
  else {
    writeFileSync(FILE, text, "utf8");
    console.log(`validation/history.json: ${rows.length} versions, ${rows[0].version} to ${rows[rows.length - 1].version}`);
  }
}
