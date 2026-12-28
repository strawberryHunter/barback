/** The first screen: a place to drop a file, with six molecules to try. */
import { DropZone, NameBox } from "./DropZone";
import { Logo } from "./Sidebar";
import { Benchmark, Built, Sources } from "./Standing";
import { cx, FOCUS } from "./ui";

export interface ExampleFile {
  file: string;
  name: string;
  what: string;
}

export const EXAMPLES: ExampleFile[] = [
  { file: "ibuprofen.pdb", name: "Ibuprofen", what: "worked out here, 6 beads" },
  { file: "caffeine.pdb", name: "Caffeine", what: "a published model" },
  { file: "ATP.pdb", name: "ATP", what: "charges and virtual sites" },
  { file: "ENAPH.pdb", name: "1-ethylnaphthalene", what: "two fused rings" },
  { file: "cholesterol.sdf", name: "Cholesterol", what: "four fused rings and a tail, 9 beads" },
  { file: "aspirin.sdf", name: "Aspirin", what: "an SDF file from PubChem, 5 beads" },
];

export function Landing({ onOpenFiles, onExample, onLookup, seed, onBack, onModels, busy, isHeld, error }: { onOpenFiles: () => void; onExample: (file: string) => void; onLookup: (query: string) => void; seed: { text: string; n: number } | null; onBack: () => void; onModels: () => void; busy: boolean; isHeld: boolean; error: string | null }) {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:py-10">
      <div className="flex items-start gap-3">
        <Logo className="mt-1 size-9 shrink-0 text-accent" />
        <h1 className="text-[30px] font-semibold leading-tight text-ink sm:text-[40px]">Drop a molecule, get its Martini 3 beads</h1>
      </div>
      <p className="mt-3 max-w-[900px] text-[17.5px] leading-relaxed text-muted">
        Barback groups the atoms of a molecule into coarse-grained beads, gives every bead its type with the published beads it was read off, and writes the mapping, the topology and a folder that runs
        in GROMACS as it is. Molecules that already have a published Martini 3 model are recognised and used as they are.
      </p>

      <div className="mt-6">
        <Benchmark />
      </div>

      <div className="mt-6 grid gap-x-6 gap-y-5 min-[1100px]:grid-cols-2">
        <DropZone size="large" title="Drop a structure file here" hint="A molecule with all its atoms: PDB, GRO, ITP, SDF, MOL2 or XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
        <div>
          <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
          <h2 className="mt-5 text-[16.5px] font-semibold text-ink">Or start with one of these</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <li key={e.file}>
                <button
                  type="button"
                  disabled={busy}
                  title={e.what}
                  aria-label={`${e.name}: ${e.what}`}
                  onClick={() => onExample(e.file)}
                  className={cx("h-10 rounded-lg border border-line bg-paper px-3 text-[16.5px] text-ink hover:bg-raised disabled:opacity-40", FOCUS)}
                >
                  {e.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[16.5px] text-warn">
          {error}
        </p>
      )}

      <div className="mt-9">
        <Built onModels={onModels} />
      </div>

      <div className="mt-9">
        <Sources />
      </div>

      <p className="mt-9 text-[16.5px] text-muted">
        Beads already, and the atoms are what you need?{" "}
        <button type="button" onClick={onBack} className={cx("text-accent underline underline-offset-2", FOCUS)}>
          Put the atoms back on a Martini system
        </button>
      </p>
    </div>
  );
}
