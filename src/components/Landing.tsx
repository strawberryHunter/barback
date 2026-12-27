/** The start of the page: one place to drop a file, and an example for people who have none at hand. */
import { FileDown, Upload } from "lucide-react";
import { Button } from "./ui";

export function Landing({ onFiles, onExample, busy, error }: { onFiles: () => void; onExample: () => void; busy: boolean; error: string | null }) {
  return (
    <div className="mx-auto flex max-w-[760px] flex-col items-center px-4 pb-20 pt-12 text-center sm:pt-20">
      <h1 className="text-[34px] font-semibold leading-[1.1] tracking-tight text-ink sm:text-[44px]">
        Drop a molecule, get its <span className="text-gradient">Martini 3</span> beads.
      </h1>
      <p className="mt-4 max-w-[560px] text-[15px] leading-relaxed text-muted">
        A structure file is all it takes: BeadLens groups the atoms into beads, gives every bead its type, and writes the
        mapping and the topology you need to run it. Published models are recognised and used as they are.
      </p>
      <button
        type="button"
        onClick={onFiles}
        className="dots mt-10 w-full rounded-3xl border-2 border-dashed border-line bg-surface/60 px-6 py-14 transition-colors hover:border-accent/60 hover:bg-raised/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <span className="grid place-items-center gap-3">
          <Upload className="size-7 text-accent" />
          <span className="text-[17px] font-semibold text-ink">{busy ? "Reading the file…" : "Drop a PDB, GRO, ITP, SDF, MOL2 or XYZ file"}</span>
          <span className="text-[13px] text-muted">or click to choose one · everything stays in your browser</span>
        </span>
      </button>
      {error && <p className="mt-4 rounded-xl border border-warn/40 bg-warn/10 px-4 py-2 text-[13px] text-warn">{error}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Button icon={<FileDown className="size-3.5" />} onClick={onExample} disabled={busy}>
          Try the example: 1-ethylnaphthalene
        </Button>
      </div>
    </div>
  );
}
