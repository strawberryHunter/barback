/** Does the coarse-grained molecule still behave like the atomistic one? Surface, size, and oil against water. */
import { ExternalLink, Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { MoleculeResult } from "../lib/analyze";
import { writeMolfile } from "../lib/molfile";
import { lookupLogP, type LookupResult } from "../lib/pubchem";
import { Button } from "./ui";

const round = (x: number | null, n: number) => (x === null ? "\u2014" : x.toFixed(n));
const sign = (x: number) => `${x >= 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(2)}`;

interface Row {
  what: string;
  atoms: string;
  beads: string;
  measured: string;
  note: string;
}

/** The measured log P from PubChem, asked for only when the button is pressed. */
function Lookup({ molecule }: { molecule: MoleculeResult }) {
  const [state, setState] = useState<{ busy: boolean; found?: LookupResult | null; error?: string }>({ busy: false });
  useEffect(() => setState({ busy: false }), [molecule]);

  const ask = async () => {
    setState({ busy: true });
    try {
      const molfile = writeMolfile(molecule.chem, molecule.xyz, molecule.name);
      const found = await lookupLogP(molfile, molecule.formula, (url, init) => fetch(url, init));
      setState({ busy: false, found });
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : String(error) });
    }
  };

  if (state.found) {
    return (
      <div className="border-t border-line px-4 py-2.5 text-[13.5px] text-muted">
        <p className="text-ink">
          Measured at PubChem, for {state.found.title}:{" "}
          <span className="nums font-semibold">{state.found.values.map((v) => (v.value >= 0 ? `+${v.value.toFixed(2)}` : `\u2212${Math.abs(v.value).toFixed(2)}`)).join(", ")}</span> log P
        </p>
        <ul className="mt-1 space-y-0.5">
          {state.found.values.map((v) => (
            <li key={`${v.value}|${v.reference}`}>
              {v.value >= 0 ? "+" : "\u2212"}
              {Math.abs(v.value).toFixed(2)} {v.reference || "source not named"}
            </li>
          ))}
        </ul>
        <a href={state.found.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-accent underline underline-offset-2">
          PubChem CID {state.found.cid} <ExternalLink className="size-3" />
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line px-4 py-2.5">
      <Button size="sm" icon={<Search className="size-3.5" />} onClick={() => void ask()} disabled={state.busy || !molecule.chem.atoms.length}>
        {state.busy ? "Asking PubChem…" : "Look the measured value up"}
      </Button>
      <span className="text-[13.5px] text-muted">
        {state.found === null
          ? "PubChem holds no measured log P for this structure."
          : state.error
            ? `PubChem could not be asked: ${state.error}`
            : "This one button sends the molecule to PubChem (US National Library of Medicine). Nothing else leaves your browser."}
      </span>
    </div>
  );
}

export function Checks({ molecule }: { molecule: MoleculeResult }) {
  const { logP } = molecule;
  const off = molecule.sasaAA && molecule.sasaCG ? (100 * (molecule.sasaCG - molecule.sasaAA)) / molecule.sasaAA : null;
  // how far the fit is from a value that was measured or simulated, when that is more than three of its own errors
  const known = logP.measured ?? logP.published;
  const apart = logP.trusted && known !== null && Math.abs(logP.value - known) > 3 * logP.sd ? Math.abs(logP.value - known) : null;
  const rows: Row[] = [
    {
      what: "Surface (nm\u00b2)",
      atoms: round(molecule.sasaAA, 2),
      beads: round(molecule.sasaCG, 2),
      measured: molecule.sasaPublished ? `${molecule.sasaPublished.aa.toFixed(2)} / ${molecule.sasaPublished.cg.toFixed(2)}` : "\u2014",
      note: off === null ? "needs positions in the file" : `${off >= 0 ? "+" : "\u2212"}${Math.abs(off).toFixed(1)}% with the beads; a 0.191 nm probe, the radius of Martini water`,
    },
    {
      what: "Radius of gyration (nm)",
      atoms: round(molecule.rgAA, 3),
      beads: round(molecule.rgCG, 3),
      measured: "\u2014",
      note: "mass weighted over the atoms, unweighted over the beads",
    },
    {
      what: "Octanol\u2013water log P",
      atoms: "\u2014",
      beads: logP.trusted ? `${sign(logP.value)} \u00b1 ${logP.sd.toFixed(2)}` : "not given",
      measured: logP.measured !== null ? sign(logP.measured) : logP.published !== null ? `${sign(logP.published)} simulated` : "\u2014",
      note: logP.trusted
        ? `${logP.dG.toFixed(1)} kJ/mol from the bead types, fitted on 178 published metabolite models${apart !== null ? `. It misses the ${logP.measured !== null ? "measured" : "simulated"} value by ${apart.toFixed(1)} log P, further than the fit can explain` : ""}`
        : `the fit covers ${logP.covers.min.toFixed(1)} to ${logP.covers.max.toFixed(1)} log P${logP.unknown.length ? `, and it has never seen a ${logP.unknown.join(", ")} bead` : ""}; this molecule falls outside it`,
    },
  ];

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[14.5px]">
        <thead>
          <tr className="border-b border-line text-[13.5px] text-muted">
            <th scope="col" className="px-4 py-2 font-normal">
              What
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              Atoms
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              Beads
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              {molecule.logP.measured !== null || molecule.sasaPublished ? "Published" : "—"}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.what}>
              <th scope="row" className="px-4 py-2.5 font-normal align-top">
                <span className="block text-ink">{row.what}</span>
                <span className="block text-[13.5px] text-muted">{row.note}</span>
              </th>
              <td className="nums px-3 py-2.5 text-right align-top text-ink">{row.atoms}</td>
              <td className="nums px-3 py-2.5 text-right align-top text-ink">{row.beads}</td>
              <td className="nums px-3 py-2.5 text-right align-top text-muted">{row.measured}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {molecule.logP.reference && <p className="border-t border-line px-4 py-2 text-[13.5px] text-muted">Measured log P from {molecule.logP.reference}.</p>}
      {molecule.logP.measured === null && <Lookup molecule={molecule} />}
    </div>
  );
}
