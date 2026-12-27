import { AlertTriangle, Download, FileText, Film, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Beads } from "./components/Beads";
import { Landing } from "./components/Landing";
import { Partition } from "./components/Partition";
import { Structure } from "./components/Structure";
import { TopBar } from "./components/TopBar";
import { Button, Card, Formula, Pill, Stat } from "./components/ui";
import type { Analysis } from "./lib/analyze";
import { report } from "./lib/report";
import { zip } from "./lib/zip";
import { chartTheme, useTheme } from "./theme";
import { analyzeFile, renderFilm, warmUp } from "./worker/client";

const EXAMPLE = `${import.meta.env.BASE_URL}example/ENAPH.pdb`;

function download(name: string, data: BlobPart, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function App() {
  const { mode, setMode, dark } = useTheme();
  const theme = chartTheme(dark);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filming, setFilming] = useState<number | null>(null);
  const [which, setWhich] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => warmUp(), []);

  const run = useCallback(async (text: string, filename: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await analyzeFile(text, filename);
      if (!result.molecules.length) throw new Error("no molecule was found in this file");
      setAnalysis(result);
      setWhich(0);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setAnalysis(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const openFiles = useCallback(
    async (files: FileList | null) => {
      const file = files?.[0];
      if (!file) return;
      await run(await file.text(), file.name);
    },
    [run],
  );

  useEffect(() => {
    const over = (e: DragEvent) => {
      e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      void openFiles(e.dataTransfer?.files ?? null);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [openFiles]);

  const example = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch(EXAMPLE);
      if (!response.ok) throw new Error(`the example could not be read (${response.status})`);
      await run(await response.text(), "ENAPH.pdb");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }, [run]);

  const molecule = analysis?.molecules[which] ?? null;
  const stem = (molecule?.match?.id ?? molecule?.name ?? "molecule").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20) || "molecule";
  const paper = useCallback(() => {
    if (!analysis) return;
    download(`${stem}_martini3.pdf`, report(analysis, which) as BlobPart, "application/pdf");
  }, [analysis, stem, which]);
  const movie = useCallback(async () => {
    if (!analysis) return;
    setFilming(0);
    setError(null);
    try {
      const { mp4, seconds } = await renderFilm(analysis, which, (part) => setFilming(part));
      download(`${stem}_martini3_${Math.round(seconds)}s.mp4`, mp4 as BlobPart, "video/mp4");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFilming(null);
    }
  }, [analysis, stem, which]);
  const everything = useCallback(() => {
    if (!analysis || !molecule?.files) return;
    const files = [
      { name: `${stem}/${stem}_mapping.ndx`, text: molecule.files.ndx },
      { name: `${stem}/${stem}_mapping.map`, text: molecule.files.map },
      { name: `${stem}/${stem}_cg.itp`, text: molecule.files.itp },
      { name: `${stem}/${stem}_cg.gro`, text: molecule.files.gro },
      { name: `${stem}/${stem}_beadlens.json`, text: `${JSON.stringify({ file: analysis.file, molecule: { ...molecule, files: undefined } }, null, 1)}\n` },
      { name: `${stem}/${stem}_report.pdf`, bytes: report(analysis, which) },
    ];
    download(`${stem}_martini3.zip`, zip(files), "application/zip");
  }, [analysis, molecule, stem, which]);

  return (
    <div className="min-h-dvh">
      <input ref={picker} type="file" className="hidden" onChange={(e) => void openFiles(e.target.files)} accept=".pdb,.ent,.gro,.itp,.top,.xyz,.mol,.sdf,.mol2" />
      <TopBar theme={mode} onTheme={setMode} onFiles={() => picker.current?.click()} onHome={() => setAnalysis(null)} busy={busy} />
      {!analysis || !molecule ? (
        <Landing onFiles={() => picker.current?.click()} onExample={() => void example()} busy={busy} error={error} />
      ) : (
        <main className="mx-auto max-w-[1500px] space-y-4 px-4 py-5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[22px] font-semibold tracking-tight text-ink">{molecule.name}</h1>
            <Formula text={molecule.formula} />
            {molecule.origin === "published" ? (
              <Pill tone="ok">published model{molecule.match ? ` · ${molecule.match.id}` : ""}</Pill>
            ) : (
              <Pill>worked out here, not published</Pill>
            )}
            {analysis.molecules.length > 1 && (
              <select
                className="h-8 rounded-lg border border-line bg-bg px-2 text-[13px] text-ink"
                value={which}
                onChange={(e) => {
                  setWhich(Number(e.target.value));
                  setSelected(null);
                }}
              >
                {analysis.molecules.map((m, i) => (
                  <option key={i} value={i}>
                    {m.name} · {m.formula} {m.kind === "molecule" ? "" : `(${m.kind})`}
                  </option>
                ))}
              </select>
            )}
            <div className="flex-1" />
            <Button icon={<RefreshCw className="size-3.5" />} onClick={() => setAnalysis(null)}>
              Another file
            </Button>
            <Button icon={<FileText className="size-3.5" />} onClick={paper}>
              Report (PDF)
            </Button>
            <Button icon={<Film className="size-3.5" />} onClick={() => void movie()} disabled={filming !== null}>
              {filming === null ? "Film (MP4)" : `Filming ${Math.round(filming * 100)}%`}
            </Button>
            <Button variant="primary" icon={<Download className="size-3.5" />} onClick={everything} disabled={!molecule.files}>
              Download everything
            </Button>
          </div>

          {error && (
            <Card className="flex items-start gap-2 px-4 py-3 text-[13px] text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </Card>
          )}

          {molecule.kind !== "molecule" && (
            <Card className="flex items-start gap-2 px-4 py-3 text-[13px] text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                This part of the file is {molecule.kind === "polymer" ? "a protein or a nucleic acid: map it with martinize2" : "water or an ion: Martini 3 has models for those already"}.
              </span>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
            <Card className="overflow-hidden">
              <div className="border-b border-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                {molecule.xyz.length ? "the molecule as it sits in your file" : "drawn from the bonds; your file holds no positions"}
              </div>
              <div className="px-2 py-2">
                <Structure molecule={molecule} theme={theme} selected={selected} onSelect={setSelected} />
              </div>
              <div className="grid grid-cols-2 divide-x divide-line border-t border-line sm:grid-cols-5">
                <Stat label="beads" value={molecule.beads.length} />
                <Stat
                  label="surface atoms → beads"
                  value={molecule.sasaAA && molecule.sasaCG ? `${molecule.sasaAA.toFixed(2)} → ${molecule.sasaCG.toFixed(2)} nm²` : "—"}
                  hint="solvent accessible surface with a 0.191 nm probe, the radius of Martini water; the two should be within a few per cent of each other"
                />
                <Stat label="Rg atomistic" value={molecule.rgAA ? `${molecule.rgAA.toFixed(3)} nm` : "—"} hint="radius of gyration of the atoms, mass weighted" />
                <Stat label="Rg beads" value={molecule.rgCG ? `${molecule.rgCG.toFixed(3)} nm` : "—"} hint="radius of gyration of the mapped beads" />
                {molecule.origin === "predicted" && (
                  <Stat
                    label="ways to cut it"
                    value={molecule.covers > 9999 ? molecule.covers.toExponential(1).replace("e+", " × 10^") : Math.round(molecule.covers)}
                    hint="how many mappings the molecule allows at all; this one is the most likely of them, and each bead's own probability is in the table"
                  />
                )}
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="overflow-hidden">
                <div className="border-b border-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">beads and their types</div>
                <Beads molecule={molecule} theme={theme} selected={selected} onSelect={setSelected} />
              </Card>
              {molecule.kind === "molecule" && molecule.beads.length > 0 && <Partition molecule={molecule} />}
              {(molecule.notes.length > 0 || analysis.file.notes.length > 0) && (
                <Card className="space-y-1.5 px-4 py-3 text-[12.5px] text-muted">
                  {[...analysis.file.notes, ...molecule.notes].map((note) => (
                    <p key={note}>· {note}</p>
                  ))}
                </Card>
              )}
              {molecule.files && (
                <Card className="divide-y divide-line">
                  {(
                    [
                      ["mapping.ndx", molecule.files.ndx],
                      ["mapping.map", molecule.files.map],
                      ["topology.itp", molecule.files.itp],
                      ["beads.gro", molecule.files.gro],
                    ] as const
                  ).map(([name, text]) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => download(`${(molecule.match?.id ?? "molecule").toLowerCase()}_${name}`, text)}
                      className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] text-ink hover:bg-raised"
                    >
                      <span className="font-mono">{name}</span>
                      <Download className="size-3.5 text-muted" />
                    </button>
                  ))}
                </Card>
              )}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
