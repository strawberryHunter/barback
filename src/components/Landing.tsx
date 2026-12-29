/** The first screen: a place to drop a file beside the picture of one molecule worked out here, then how Barback does and how it was built. */
import { DropZone, NameBox } from "./DropZone";
import { Logo } from "./Sidebar";
import { Preview } from "./Preview";
import { Benchmark, Built, Checked, Sources } from "./Standing";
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

export function Landing({ onOpenFiles, onExample, onLookup, seed, onBack, onModels, busy, isHeld, error, dark }: { onOpenFiles: () => void; onExample: (file: string) => void; onLookup: (query: string) => void; seed: { text: string; n: number } | null; onBack: () => void; onModels: () => void; busy: boolean; isHeld: boolean; error: string | null; dark: boolean }) {
  const [shown, ...others] = EXAMPLES;
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-7 sm:py-8">
      <div className="flex items-start gap-3">
        <Logo className="mt-1 size-9 shrink-0 text-accent" />
        <h1 className="text-[30px] font-semibold leading-tight text-ink sm:text-[40px]">Drop a molecule, get its Martini 3 beads</h1>
      </div>
      <p className="mt-2 text-[18px] leading-snug text-muted">The mapping, the bead types and a GROMACS folder that runs as it is.</p>

      <div className="mt-5 grid gap-x-6 gap-y-5 min-[1100px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-1 flex-col">
            <DropZone size="large" title="Drop a structure file here" hint="PDB, GRO, ITP, SDF, MOL2 or XYZ, with all its atoms" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
          </div>
          <NameBox size="large" busy={busy} onLookup={onLookup} seed={seed} />
        </div>
        <Preview file={shown.file} name={shown.name} dark={dark} busy={busy} onOpen={() => onExample(shown.file)} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-[17px] font-semibold text-ink">Or try</h2>
        {others.map((e) => (
          <button
            key={e.file}
            type="button"
            disabled={busy}
            title={e.what}
            aria-label={`${e.name}: ${e.what}`}
            onClick={() => onExample(e.file)}
            className={cx("h-10 rounded-lg border border-line bg-paper px-3 text-[17px] text-ink hover:bg-raised disabled:opacity-40", FOCUS)}
          >
            {e.name}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[17px] text-warn">
          {error}
        </p>
      )}

      <div className="mt-6">
        <Benchmark onModels={onModels} />
      </div>

      <div className="mt-9">
        <Built onModels={onModels} />
      </div>

      <div className="mt-9">
        <Checked />
      </div>

      <div className="mt-9">
        <Sources />
      </div>

      <p className="mt-9 text-[17px] text-muted">
        Beads already, and the atoms are what you need?{" "}
        <button type="button" onClick={onBack} className={cx("text-accent underline underline-offset-2", FOCUS)}>
          Put the atoms back on a Martini system
        </button>
      </p>
    </div>
  );
}
