/** The first screen: a place to drop a file, with four molecules to try. */
import { Upload } from "lucide-react";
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
];

export function Landing({ onOpenFiles, onExample, busy, error }: { onOpenFiles: () => void; onExample: (file: string) => void; busy: boolean; error: string | null }) {
  return (
    <div className="mx-auto w-full max-w-[720px] px-5 py-12 sm:py-16">
      <Logo className="size-10 text-accent" />
      <h1 className="mt-5 text-[30px] font-semibold leading-tight text-ink sm:text-[38px]">Drop a molecule, get its Martini 3 beads</h1>
      <p className="mt-3 max-w-[560px] text-[15px] leading-relaxed text-muted">
        Barback groups the atoms of a structure file into coarse-grained beads, gives every bead its type with the published beads it was read off, and writes the mapping and the topology you need to
        run it. Molecules that already have a published Martini 3 model are recognised and used as they are.
      </p>

      <button
        type="button"
        onClick={onOpenFiles}
        className={cx("mt-8 w-full rounded-xl border border-dashed border-line bg-side px-6 py-12 text-center transition-colors hover:border-accent hover:bg-raised", FOCUS)}
      >
        <Upload className="mx-auto size-6 text-accent" />
        <span className="mt-3 block text-[16px] font-semibold text-ink">{busy ? "Reading the file\u2026" : "Drop a structure file here"}</span>
        <span className="mt-1 block text-[13px] text-muted">PDB, GRO, ITP, SDF, MOL2 or XYZ — or click to choose one</span>
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[13px] text-warn">
          {error}
        </p>
      )}

      <h2 className="mt-10 text-[13px] font-semibold text-ink">Or start with one of these</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {EXAMPLES.map((e) => (
          <li key={e.file}>
            <button type="button" disabled={busy} onClick={() => onExample(e.file)} className={cx("w-full rounded-lg border border-line bg-paper px-3 py-2.5 text-left hover:bg-raised disabled:opacity-40", FOCUS)}>
              <span className="block text-[13.5px] text-ink">{e.name}</span>
              <span className="block text-[12px] text-muted">{e.what}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
