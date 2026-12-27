/** Writes the report for a few structures so it can be looked at. Usage: vite-node scripts/check_report.ts -- out/ file.pdb ... */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { analyze } from "../src/lib/analyze";
import { report } from "../src/lib/report";

const [out, ...files] = process.argv.slice(2);
if (!out || !files.length) throw new Error("give an output directory and at least one structure file");
mkdirSync(out, { recursive: true });
for (const file of files) {
  const analysis = analyze(readFileSync(file, "utf8"), file, { points: 960 });
  if (!analysis.molecules.length) throw new Error(`${file}: no molecule was found`);
  analysis.molecules.forEach((m, i) => {
    const name = join(out, `${basename(file).replace(/\.[a-z0-9]+$/i, "")}${i ? `-${i + 1}` : ""}.pdf`);
    writeFileSync(name, report(analysis, i));
    console.log(`${name}  ${m.name}  ${m.beads.length} beads  ${m.origin}  ${m.notes.length} notes`);
  });
}
