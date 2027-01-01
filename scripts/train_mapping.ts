/**
 * Fits the weights of src/lib/mapping.ts to the published mappings (of the data sets that teach it) and writes src/data/weights.json.
 * How well the method does on molecules it has not seen is measured by scripts/benchmark.ts.
 *
 *   npx vite-node scripts/train_mapping.ts
 */
import { writeFileSync } from "node:fs";
import { library } from "../src/lib/library";
import { FEATURES, TileCounts } from "../src/lib/mapping";
import { entriesOf, fit, L2, prepare } from "./cv";

const entries = entriesOf(library()).filter((e) => e.teaches);
const counts = new TileCounts();
for (const e of entries) counts.add(e.s);
const usable = entries.filter((e) => e.trainable);
const { x, iterations, value } = fit(usable.map((e) => prepare(e, counts)));
const features = Object.fromEntries(FEATURES.map((f, i) => [f, Number(x[i].toFixed(4))]));
writeFileSync(new URL("../src/data/weights.json", import.meta.url), `${JSON.stringify({ l2: L2, molecules: usable.length, features }, null, 1)}\n`);
console.log(`fitted on ${usable.length} molecules in ${iterations} iterations, penalised -log likelihood ${value.toFixed(1)}`);
console.log(`left out, because an atom is in no bead or a bead is not a connected group: ${entries.filter((e) => !e.trainable).map((e) => e.s.id).join(" ")}`);
