/** Bond lengths and angles of the beads over an atomistic trajectory, beside what the model has. */
import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import type { BondedTerm } from "../lib/bonded";
import { beadName } from "../lib/writers";
import { Button, cx } from "./ui";

export interface Strip {
  /** where the band of mean - sd to mean + sd starts and how wide it is, in % of the axis */
  left: number;
  width: number;
  /** the smallest and the largest value of the trajectory, in % */
  from: number;
  to: number;
  /** the value of the model, in % */
  model: number;
}

/** One term on an axis from `low` to `high`: everything in percent of that axis, kept inside it. */
export function stripOf(term: Pick<BondedTerm, "mean" | "sd" | "min" | "max" | "model">, low: number, high: number): Strip {
  if (!(high > low)) throw new Error(`an axis from ${low} to ${high} has no length`);
  const at = (value: number) => Math.max(0, Math.min(100, (100 * (value - low)) / (high - low)));
  const left = at(term.mean - term.sd);
  return { left, width: Math.max(0.6, at(term.mean + term.sd) - left), from: at(term.min), to: at(term.max), model: at(term.model) };
}

/** The axis for a group of terms: lengths from a little under the shortest to a little over the longest, in tenths of a nm; angles from 0 to 180 degrees. */
export function axisOf(terms: readonly Pick<BondedTerm, "kind" | "min" | "max" | "model">[]): { low: number; high: number } {
  if (terms.some((t) => t.kind === "angle")) return { low: 0, high: 180 };
  const least = Math.min(...terms.map((t) => Math.min(t.min, t.model)));
  const most = Math.max(...terms.map((t) => Math.max(t.max, t.model)));
  return { low: Math.max(0, Math.floor(least * 10 - 0.5) / 10), high: Math.ceil(most * 10 + 0.5) / 10 };
}

function Rows({ title, terms, molecule, unit, digits, says }: { title: string; terms: BondedTerm[]; molecule: MoleculeResult; unit: string; digits: number; says: (t: BondedTerm) => string }) {
  if (!terms.length) return null;
  const axis = axisOf(terms);
  return (
    <div>
      <h3 className="flex items-baseline justify-between gap-3 text-[17.5px] font-semibold text-ink">
        {title}
        <span className="nums text-[16px] font-normal text-muted">
          axis {axis.low} to {axis.high} {unit}
        </span>
      </h3>
      <ul className="mt-1.5 space-y-2">
        {terms.map((t) => {
          const s = stripOf(t, axis.low, axis.high);
          return (
            <li key={t.beads.join("-")}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-[17px] text-ink">
                  {t.beads.map((k) => beadName(molecule.beads[k], k, molecule.chem)).join("\u2013")}
                  {t.kind === "constraint" && <span className="text-muted"> fixed</span>}
                </span>
                <span className="nums text-[16.5px] text-ink">
                  {t.mean.toFixed(digits)} ± {t.sd.toFixed(digits)} {unit}
                  <span className="text-muted">; {says(t)}</span>
                </span>
              </div>
              <span className="relative mt-0.5 block h-4 rounded bg-line/50" aria-hidden="true">
                <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-accent/60" style={{ left: `${s.from}%`, width: `${Math.max(0.3, s.to - s.from)}%` }} />
                <span className="absolute inset-y-0.5 rounded bg-accent/70" style={{ left: `${s.left}%`, width: `${s.width}%` }} />
                <span className="absolute -bottom-0.5 -top-0.5 w-[3px] -translate-x-1/2 rounded bg-ink" style={{ left: `${s.model}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Bonded({ molecule, canAsk, busy, onTrajectory, onDownload }: { molecule: MoleculeResult; /** the molecule came from a file with positions */ canAsk: boolean; busy: boolean; onTrajectory: (file: File, temperature: number) => void; onDownload: (itp: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [temperature, setTemperature] = useState("300");
  const kelvin = Number(temperature);
  const bonded = molecule.bonded;
  const ask = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <input
        ref={picker}
        type="file"
        accept=".pdb,.ent,.gro"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onTrajectory(file, kelvin);
        }}
      />
      <Button size="sm" icon={<Upload className="size-4" />} disabled={busy || !canAsk || !(kelvin > 0)} onClick={() => picker.current?.click()}>
        {bonded ? "Another trajectory" : "Choose a trajectory"}
      </Button>
      <label className="flex items-center gap-2 text-[16.5px] text-muted">
        run at
        <input value={temperature} onChange={(e) => setTemperature(e.target.value)} inputMode="decimal" aria-label="Temperature of the trajectory in kelvin" className={cx("nums h-9 w-20 rounded-lg border bg-paper px-2 text-[17px] text-ink", kelvin > 0 ? "border-line" : "border-warn")} />
        K
      </label>
    </div>
  );
  if (!bonded)
    return (
      <div className="space-y-2.5 px-4 py-3">
        <p className="text-[17px] leading-snug text-muted">
          {canAsk
            ? "Give an atomistic trajectory of the same atoms in the same order, as a PDB file with several models or a .gro file with several frames. It stays in your browser."
            : "This needs a structure file with positions: a model opened by its name has none."}
        </p>
        {canAsk && (
          <p className="text-[17px] leading-snug text-muted">
            From an .xtc file: <code className="rounded bg-raised px-1.5 py-0.5 font-mono text-[16px] text-ink">gmx trjconv -s md.tpr -f md.xtc -o traj.pdb -pbc mol</code>, with the group of this molecule.
          </p>
        )}
        {canAsk && ask}
      </div>
    );
  const lengths = bonded.terms.filter((t) => t.kind !== "angle");
  const angles = bonded.terms.filter((t) => t.kind === "angle");
  return (
    <div className="space-y-4 px-4 py-3">
      <p className="text-[17px] leading-snug text-muted">
        <span className="nums text-ink">{bonded.frames}</span> frames of {bonded.file} at <span className="nums">{bonded.temperature}</span> K. Coloured band: the atoms, mapped to beads, mean ± one standard
        deviation; the thin line their whole range. Black line: the model.
      </p>
      <Rows title="Bond lengths" terms={lengths} molecule={molecule} unit="nm" digits={3} says={(t) => `model ${t.model.toFixed(3)}`} />
      <Rows title="Angles" terms={angles} molecule={molecule} unit="°" digits={1} says={(t) => `your structure ${t.model.toFixed(1)}`} />
      {angles.length > 0 && <p className="text-[17px] leading-snug text-muted">The topology of the model holds no angle terms. The one below adds them.</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button size="sm" variant="primary" icon={<Download className="size-4" />} onClick={() => onDownload(bonded.itp)}>
          Topology with these values
        </Button>
        {ask}
      </div>
      <p className="text-[16.5px] leading-snug text-muted">
        It takes the mean as length or angle and RT / sd² as force constant: a first estimate, to check in a run.
        {bonded.notes.map((note) => ` ${note.charAt(0).toUpperCase()}${note.slice(1)}.`).join("")}
      </p>
    </div>
  );
}
