/** Writes the "everything" zip the page offers, so it can be opened with real tools. Usage: vite-node scripts/check_zip.ts -- out.zip file.pdb */
import { readFileSync, writeFileSync } from "node:fs";
import { analyze } from "../src/lib/analyze";
import { report } from "../src/lib/report";
import { zip } from "../src/lib/zip";

const [out, file] = process.argv.slice(2);
if (!out || !file) throw new Error("give an output zip and a structure file");
const analysis = analyze(readFileSync(file, "utf8"), file, { points: 960 });
const m = analysis.molecules[0];
if (!m?.files) throw new Error(`${file}: no files were written for the first molecule`);
const stem = (m.match?.id ?? m.name).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20);
writeFileSync(
  out,
  zip([
    { name: `${stem}/${stem}_mapping.ndx`, text: m.files.ndx },
    { name: `${stem}/${stem}_mapping.map`, text: m.files.map },
    { name: `${stem}/${stem}_cg.itp`, text: m.files.itp },
    { name: `${stem}/${stem}_cg.gro`, text: m.files.gro },
    { name: `${stem}/${stem}_beadlens.json`, text: `${JSON.stringify({ file: analysis.file, molecule: { ...m, files: undefined } }, null, 1)}\n` },
    { name: `${stem}/${stem}_report.pdf`, bytes: report(analysis, 0) },
  ]),
);
console.log(`${out}  ${stem}  ${m.beads.length} beads`);
