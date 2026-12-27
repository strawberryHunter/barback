/**
 * Fits the free-energy sum on the published models and writes it to src/data/logp.json.
 * Usage: vite-node scripts/fit_logp.ts [-- --json validation/logp.json]
 */
import { writeFileSync } from "node:fs";
import { beadCharges } from "../src/lib/automap";
import { library } from "../src/lib/library";
import { estimateLogP, fitLogP, RT_LN10, type FitRow } from "../src/lib/logp";

const out = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : "";
const molecules = library();
/** The charge of every bead of a published model, from the formal charges of its atoms. */
const charges = (m: (typeof molecules)[number]) => beadCharges(m.chem, m.beads.map((b) => ({ atoms: b.atoms, shared: b.atoms.filter((a) => m.beads.filter((x) => x.atoms.includes(a)).length > 1) })));
const rows: FitRow[] = [];
for (const m of molecules) {
  if (typeof m.dGcg !== "number") continue;
  rows.push({ id: m.id, types: m.beads.map((b) => b.type), charges: charges(m), dG: m.dGcg });
}
console.log(`molecules in the library: ${molecules.length}; with a simulated transfer free energy: ${rows.length}`);
const model = fitLogP(rows, { source: "fitted on the Martini 3 metabolome models (Brasnett et al., J. Chem. Theory Comput. 2026, 22, 5858)" });

// against the measured values the library carries
const measured = molecules.filter((m) => typeof m.logPexp === "number" && typeof m.dGcg === "number");
const errors = measured.map((m) => estimateLogP(m.beads.map((b) => b.type), charges(m), model).logP - (m.logPexp as number));
const mean = measured.reduce((t, m) => t + (m.logPexp as number), 0) / Math.max(1, measured.length);
const spread = measured.reduce((t, m) => t + ((m.logPexp as number) - mean) ** 2, 0);
const rmse = Math.sqrt(errors.reduce((t, e) => t + e * e, 0) / Math.max(1, errors.length));
model.experiment = {
  molecules: measured.length,
  rmse,
  mae: errors.reduce((t, e) => t + Math.abs(e), 0) / Math.max(1, errors.length),
  r2: 1 - (rmse * rmse * errors.length) / spread,
};

// how the simulated numbers themselves compare with the measured ones, for scale
const cgErrors = measured.map((m) => (m.dGcg as number) / RT_LN10 - (m.logPexp as number));
const cgRmse = Math.sqrt(cgErrors.reduce((t, e) => t + e * e, 0) / cgErrors.length);

console.log(`groups: ${model.groups.length}  ridge: ${model.lambda}  sizes: S ${model.size.S} T ${model.size.T}`);
console.log(`leaving one molecule out: RMSE ${model.loo.rmse.toFixed(2)} kJ/mol (${(model.loo.rmse / RT_LN10).toFixed(2)} logP), MAE ${model.loo.mae.toFixed(2)}, R2 ${model.loo.r2.toFixed(3)}`);
console.log(`against measured logP (${measured.length} molecules): this model RMSE ${rmse.toFixed(2)}, R2 ${model.experiment.r2.toFixed(3)}; the simulations themselves RMSE ${cgRmse.toFixed(2)}`);
console.log(
  model.groups
    .map((g, i) => `${g.padEnd(3)} ${model.weights[i].toFixed(1).padStart(7)} kJ/mol`)
    .join("\n"),
);
writeFileSync("src/data/logp.json", `${JSON.stringify(model, null, 1)}\n`);
if (out) {
  writeFileSync(
    out,
    `${JSON.stringify(
      {
        fitted: model.trained,
        loo: model.loo,
        experiment: model.experiment,
        simulationsAgainstExperiment: { molecules: measured.length, rmse: cgRmse },
        fittedAgainstSimulated: rows.map((r) => ({ id: r.id, dGsimulated: r.dG, dGfitted: estimateLogP(r.types, r.charges, model).dG })),
        molecules: measured.map((m) => ({
          id: m.id,
          name: m.name,
          logPexp: m.logPexp,
          logPcg: (m.dGcg as number) / RT_LN10,
          logPfit: estimateLogP(m.beads.map((b) => b.type), charges(m), model).logP,
        })),
      },
      null,
      1,
    )}\n`,
  );
  console.log(`wrote ${out}`);
}
