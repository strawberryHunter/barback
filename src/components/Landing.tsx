/** The first screen: a place to drop a file, with six molecules to try. */
import { DropZone } from "./DropZone";
import { Logo } from "./Sidebar";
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

export function Landing({ onOpenFiles, onExample, onBack, busy, isHeld, error }: { onOpenFiles: () => void; onExample: (file: string) => void; onBack: () => void; busy: boolean; isHeld: boolean; error: string | null }) {
  return (
    <div className="mx-auto w-full max-w-[720px] px-5 py-12 sm:py-16">
      <Logo className="size-10 text-accent" />
      <h1 className="mt-5 text-[34px] font-semibold leading-tight text-ink sm:text-[44px]">Drop a molecule, get its Martini 3 beads</h1>
      <p className="mt-3 max-w-[560px] text-[18.5px] leading-relaxed text-muted">
        Barback groups the atoms of a structure file into coarse-grained beads, gives every bead its type with the published beads it was read off, and writes the mapping and the topology you need to
        run it. Molecules that already have a published Martini 3 model are recognised and used as they are.
      </p>

      <div className="mt-8">
        <DropZone size="large" title="Drop a structure file here" hint="A molecule with all its atoms: PDB, GRO, ITP, SDF, MOL2 or XYZ" isHeld={isHeld} busy={busy} onChoose={onOpenFiles} />
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[16.5px] text-warn">
          {error}
        </p>
      )}

      <h2 className="mt-10 text-[16.5px] font-semibold text-ink">Or start with one of these</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {EXAMPLES.map((e) => (
          <li key={e.file}>
            <button type="button" disabled={busy} onClick={() => onExample(e.file)} className={cx("w-full rounded-lg border border-line bg-paper px-3 py-2.5 text-left hover:bg-raised disabled:opacity-40", FOCUS)}>
              <span className="block text-[17px] text-ink">{e.name}</span>
              <span className="block text-[15.5px] text-muted">{e.what}</span>
            </button>
          </li>
        ))}
      </ul>

      <p className="mt-10 text-[16.5px] text-muted">
        Beads already, and the atoms are what you need?{" "}
        <button type="button" onClick={onBack} className={cx("text-accent underline underline-offset-2", FOCUS)}>
          Put the atoms back on a Martini system
        </button>
      </p>
    </div>
  );
}
