/** Oil against water: what the published model measured, what was measured in a lab, and what the beads suggest. */
import type { MoleculeResult } from "../lib/analyze";
import { Card } from "./ui";

const sign = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}`;

export function Partition({ molecule }: { molecule: MoleculeResult }) {
  const { logP } = molecule;
  const rows: { label: string; value: string; hint: string }[] = [];
  if (logP.published !== null)
    rows.push({
      label: "simulated for the published model",
      value: `${sign(logP.published)} log P`,
      hint: `${logP.publishedDG!.toFixed(2)} kJ/mol of transfer, from the paper this model comes from`,
    });
  if (logP.measured !== null)
    rows.push({ label: "measured in a lab", value: `${sign(logP.measured)} log P`, hint: logP.reference ? `reference: ${logP.reference}` : "from the library this molecule comes from" });
  rows.push(
    logP.trusted
      ? { label: "from the bead types", value: `${sign(logP.value)} ± ${logP.sd.toFixed(2)} log P`, hint: `${logP.dG.toFixed(1)} kJ/mol; the spread is one standard error of the fit` }
      : {
          label: "from the bead types",
          value: "not given",
          hint: `the fit covers molecules between ${logP.covers.min.toFixed(1)} and ${logP.covers.max.toFixed(1)} log P${logP.unknown.length ? `, and it has never seen a ${logP.unknown.join(", ")} bead` : ""}; this molecule falls outside it`,
        },
  );

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">oil against water</div>
      <div className="divide-y divide-line">
        {rows.map((row) => (
          <div key={row.label} className="px-4 py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12.5px] text-muted">{row.label}</span>
              <span className="text-[14px] font-semibold tabular-nums text-ink">{row.value}</span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-muted">{row.hint}</p>
          </div>
        ))}
      </div>
      <p className="border-t border-line px-4 py-2.5 text-[11.5px] text-muted">
        The sum over beads was fitted on 178 published Martini 3 metabolite models and reproduces their simulated free energies to ±0.64 log P when each is left out in turn. It is
        not a simulation of your molecule: for one, run a free-energy calculation with the topology below.
      </p>
    </Card>
  );
}
