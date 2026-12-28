import { AlertTriangle, Download, ExternalLink, FileText, Film, Menu, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Beads } from "./components/Beads";
import { Checks } from "./components/Checks";
import { FileViewer } from "./components/Files";
import { Guide } from "./components/Guide";
import { Models } from "./components/Models";
import { Landing } from "./components/Landing";
import { Sidebar, type OpenFile } from "./components/Sidebar";
import { MoleculeThumb, Structure } from "./components/Structure";
import { Button, cx, FOCUS, Formula, IconButton, manyWays, Panel, Pill } from "./components/ui";
import type { Analysis, Choice } from "./lib/analyze";
import { explainType } from "./lib/guide";
import type { CatalogueEntry } from "./lib/library";
import { report } from "./lib/report";
import { beadName } from "./lib/writers";
import { zip } from "./lib/zip";
import { useTheme } from "./theme";
import { analyzeFile, analyzeModel, askCatalogue, renderFilm, warmUp } from "./worker/client";

const ALTERNATIVES = 6;

function download(name: string, data: BlobPart, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** One thing the page has open: a file that was read, or a published model that was looked up. */
interface Opened {
  id: number;
  title: string;
  /** what to ask the worker again when a choice changes */
  source: { kind: "file"; text: string; filename: string } | { kind: "model"; key: string };
  analysis: Analysis;
  choices: Record<number, Choice>;
}

const stemOf = (name: string) => name.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24) || "molecule";

/** The type of a bead in one sentence. */
function meaning(type: string): string {
  const { size, family, level, labels } = explainType(type);
  const parts = [`${size.name.toLowerCase()}, about ${size.atoms} heavy atoms`, family.name.toLowerCase(), level.words.replace(/\.$/, ""), ...labels.map((l) => l.name)];
  return `${type}: ${parts.join("; ")}.`;
}

export default function App() {
  const { mode, setMode, dark } = useTheme();
  const [opened, setOpened] = useState<Opened[]>([]);
  const [active, setActive] = useState<{ file: number; molecule: number } | null>(null);
  const [view, setView] = useState<"molecule" | "guide" | "models">("molecule");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filming, setFilming] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [catalogue, setCatalogue] = useState<{ models: CatalogueEntry[]; counts: Record<string, number> }>({ models: [], counts: {} });
  const [drawer, setDrawer] = useState(false);
  const [panel, setPanel] = useState<"beads" | "files">("beads");
  const picker = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    warmUp();
    void askCatalogue()
      .then(setCatalogue)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const show = useCallback((entry: Opened) => {
    setOpened((before) => [entry, ...before.filter((o) => o.id !== entry.id)].slice(0, 8));
    setActive({ file: entry.id, molecule: 0 });
    setView("molecule");
    setSelected(null);
    setPanel("beads");
    setDrawer(false);
  }, []);

  const openText = useCallback(
    async (text: string, filename: string) => {
      setBusy(true);
      setError(null);
      try {
        const analysis = await analyzeFile(text, filename, { alternatives: ALTERNATIVES });
        if (!analysis.molecules.length) throw new Error("no molecule was found in this file");
        show({ id: nextId.current++, title: filename, source: { kind: "file", text, filename }, analysis, choices: {} });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [show],
  );

  const openModel = useCallback(
    async (key: string) => {
      setBusy(true);
      setError(null);
      try {
        const analysis = await analyzeModel(key);
        show({ id: nextId.current++, title: analysis.molecules[0]?.name ?? key, source: { kind: "model", key }, analysis, choices: {} });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [show],
  );

  const openFiles = useCallback(
    async (list: FileList | null) => {
      for (const file of [...(list ?? [])].slice(0, 8)) await openText(await file.text(), file.name);
    },
    [openText],
  );

  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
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

  const example = useCallback(
    async (file: string) => {
      setBusy(true);
      setError(null);
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}example/${file}`);
        if (!response.ok) throw new Error(`the example could not be read (${response.status})`);
        await openText(await response.text(), file);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [openText],
  );

  const current = opened.find((o) => o.id === active?.file) ?? null;
  const which = active?.molecule ?? 0;
  const molecule = current?.analysis.molecules[which] ?? null;

  /** Asks the worker again with what the person chose for this molecule. */
  const choose = useCallback(
    async (change: (before: Choice) => Choice) => {
      if (!current) return;
      const before = current.choices[which] ?? { mapping: 0, types: {} };
      const choices = { ...current.choices, [which]: change(before) };
      setBusy(true);
      setError(null);
      try {
        const analysis =
          current.source.kind === "file" ? await analyzeFile(current.source.text, current.source.filename, { alternatives: ALTERNATIVES, choices }) : await analyzeModel(current.source.key, choices);
        setOpened((list) => list.map((o) => (o.id === current.id ? { ...o, analysis, choices } : o)));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [current, which],
  );

  const setType = useCallback((bead: number, type: string) => void choose((before) => ({ ...before, types: { ...before.types, [bead]: type } })), [choose]);
  const resetType = useCallback(
    (bead: number) =>
      void choose((before) => {
        const types = { ...before.types };
        delete types[bead];
        return { ...before, types };
      }),
    [choose],
  );
  // another way of cutting the molecule starts the bead types over
  const setMapping = useCallback((mapping: number) => void choose(() => ({ mapping, types: {} })), [choose]);

  const stem = stemOf(molecule?.match?.id ?? molecule?.name ?? "molecule");
  const paper = useCallback(() => {
    if (!current) return;
    download(`${stem}_martini3.pdf`, report(current.analysis, which) as BlobPart, "application/pdf");
  }, [current, stem, which]);

  const movie = useCallback(async () => {
    if (!current) return;
    setFilming(0);
    setError(null);
    try {
      const { mp4, seconds } = await renderFilm(current.analysis, which, setFilming);
      download(`${stem}_martini3_${Math.round(seconds)}s.mp4`, mp4 as BlobPart, "video/mp4");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFilming(null);
    }
  }, [current, stem, which]);

  const everything = useCallback(() => {
    if (!current || !molecule?.files) return;
    const files = [
      { name: `${stem}/${stem}_mapping.ndx`, text: molecule.files.ndx },
      { name: `${stem}/${stem}_mapping.map`, text: molecule.files.map },
      { name: `${stem}/${stem}_cg.itp`, text: molecule.files.itp },
      { name: `${stem}/${stem}_cg.gro`, text: molecule.files.gro },
      { name: `${stem}/${stem}_barback.json`, text: `${JSON.stringify({ file: current.analysis.file, molecule: { ...molecule, files: undefined, flat: undefined } }, null, 1)}\n` },
      { name: `${stem}/${stem}_report.pdf`, bytes: report(current.analysis, which) },
    ];
    download(`${stem}_martini3.zip`, zip(files), "application/zip");
  }, [current, molecule, stem, which]);

  // a way of cutting the molecule that is all but impossible is not worth a thumbnail
  const worth = (molecule?.mappings ?? []).map((option, i) => ({ option, i })).filter(({ option, i }) => i === molecule?.mapping || option.probability === null || option.probability >= 0.005);
  const sidebarFiles: OpenFile[] = useMemo(() => opened.map((o) => ({ id: o.id, title: o.title, molecules: o.analysis.molecules })), [opened]);
  const notes = current ? [...current.analysis.file.notes, ...(molecule?.notes ?? [])] : [];

  const sidebar = (
    <Sidebar
      files={sidebarFiles}
      active={active}
      onOpenFiles={() => picker.current?.click()}
      onPick={(file, m) => {
        setActive({ file, molecule: m });
        setView("molecule");
        setSelected(null);
        setDrawer(false);
      }}
      onClose={(file) => {
        setOpened((list) => list.filter((o) => o.id !== file));
        if (active?.file === file) setActive(null);
      }}
      view={view}
      onView={(v) => {
        setView(v);
        setDrawer(false);
      }}
      models={catalogue.models}
      onModel={(key) => void openModel(key)}
      theme={mode}
      onTheme={setMode}
      dark={dark}
      version={__APP_VERSION__}
    />
  );

  return (
    <div className="flex h-full">
      <input ref={picker} type="file" multiple className="hidden" onChange={(e) => void openFiles(e.target.files)} accept=".pdb,.ent,.gro,.itp,.top,.xyz,.mol,.sdf,.mol2" />
      <a
        href="#work"
        className={`sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-on-accent ${FOCUS}`}
      >
        Skip the list of models
      </a>

      <aside className="hidden w-[264px] shrink-0 border-r border-line bg-side lg:block">{sidebar}</aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close the menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 left-0 w-[280px] border-r border-line bg-side">
            <IconButton label="Close the menu" onClick={() => setDrawer(false)} className="absolute right-1.5 top-3">
              <X className="size-4" />
            </IconButton>
            {sidebar}
          </aside>
        </div>
      )}

      <div id="work" tabIndex={-1} className="flex min-w-0 flex-1 flex-col overflow-y-auto focus:outline-none">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2 lg:hidden">
          <IconButton label="Open the menu" onClick={() => setDrawer(true)}>
            <Menu className="size-4" />
          </IconButton>
          <span className="text-[14px] font-semibold text-ink">Barback</span>
          {busy && <span className="text-[12px] text-muted">working…</span>}
        </div>

        {view === "guide" ? (
          <main className="mx-auto w-full max-w-[900px] px-5 py-6">
            <h1 className="text-[22px] font-semibold text-ink">Bead types</h1>
            <p className="mb-4 mt-1 text-[13px] text-muted">What each Martini 3 type stands for, and which published beads have it.</p>
            <Guide counts={catalogue.counts} dark={dark} beads={molecule ? molecule.beads.map((b, k) => ({ type: b.type, name: beadName(b, k, molecule.chem) })) : []} />
          </main>
        ) : view === "models" ? (
          <main className="mx-auto w-full max-w-[900px] px-5 py-6">
            <h1 className="text-[22px] font-semibold text-ink">Models and data</h1>
            <p className="mb-4 mt-1 text-[13px] text-muted">What Barback learned from, which trained models run in this page, and how each one tests.</p>
            <Models />
          </main>
        ) : !current || !molecule ? (
          <main>
            <Landing onOpenFiles={() => picker.current?.click()} onExample={(f) => void example(f)} busy={busy} error={error} />
          </main>
        ) : (
          <main className="min-w-0 px-4 py-4 xl:px-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="text-[20px] font-semibold text-ink">{molecule.name}</h1>
              <Formula text={molecule.formula} />
              {molecule.origin === "published" ? <Pill tone="accent">published model{molecule.match ? ` · ${molecule.match.id}` : ""}</Pill> : <Pill>worked out here</Pill>}
              {current.analysis.molecules.length > 1 && (
                <label className="text-[12.5px] text-muted">
                  <span className="sr-only">Molecule in this file</span>
                  <select
                    value={which}
                    onChange={(e) => {
                      setActive({ file: current.id, molecule: Number(e.target.value) });
                      setSelected(null);
                    }}
                    className={cx("h-8 rounded-lg border border-line bg-paper px-2 text-[12.5px] text-ink", FOCUS)}
                  >
                    {current.analysis.molecules.map((m, i) => (
                      <option key={i} value={i}>
                        {m.name} · {m.formula}
                        {m.kind === "molecule" ? "" : ` (${m.kind})`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span className="flex-1" />
              <Button size="sm" icon={<Film className="size-3.5" />} onClick={() => void movie()} disabled={filming !== null || !molecule.beads.length}>
                {filming === null ? "Film" : `Filming ${Math.round(filming * 100)}%`}
              </Button>
              <Button size="sm" icon={<FileText className="size-3.5" />} onClick={paper}>
                Report
              </Button>
              {/* the span carries the reason: a disabled button takes no pointer events, so it cannot hold the title itself */}
              <span title={molecule.files ? undefined : "The files need atom positions. Open a structure file of this molecule to write them."}>
                <Button size="sm" variant="primary" icon={<Download className="size-3.5" />} onClick={everything} disabled={!molecule.files}>
                  Download the model
                </Button>
              </span>
            </div>

            <p className="mt-1 text-[12.5px] text-muted">
              {molecule.origin === "published"
                ? `The mapping and the bead types are those of the published topology. ${molecule.match?.cite ?? ""}`
                : `The most likely of ${manyWays(molecule.covers)} ways to cut this molecule into beads.`}{" "}
              {molecule.match?.topology && (
                <a href={molecule.match.topology} target="_blank" rel="noreferrer" className={cx("inline-flex items-center gap-1 text-accent underline underline-offset-2", FOCUS)}>
                  published topology <ExternalLink className="size-3" />
                </a>
              )}
            </p>

            {error && (
              <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[12.5px] text-warn">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {error}
              </p>
            )}

            {molecule.kind !== "molecule" && (
              <p className="mt-3 flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[12.5px] text-warn">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                This part of the file is {molecule.kind === "polymer" ? "a protein or a nucleic acid: map it with martinize2" : "water or an ion, which Martini 3 already has a model for"}.
              </p>
            )}

            <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_370px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
              <div className="min-w-0 space-y-4">
                <Panel className="overflow-hidden">
                  <div className="px-2 py-2">
                    <Structure molecule={molecule} dark={dark} selected={selected} onSelect={setSelected} sites={molecule.sites} />
                  </div>
                  <p className="border-t border-line px-4 py-2 text-[11.5px] text-muted">
                    {molecule.xyz.length ? "Drawn from the bonds, as a chemist draws them; the numbers below come from the positions in your file." : "This model came from the library, so there are no positions to measure."}
                    {molecule.sites.length > 0 && " A dashed ring marks a bead whose place follows from the beads it is joined to."}
                  </p>
                </Panel>

                {worth.length > 1 && (
                  <Panel title="Ways to cut it">
                    <ul className="flex gap-2 overflow-x-auto px-3 py-3">
                      {worth.map(({ option, i }) => (
                        <li key={i}>
                          <button
                            type="button"
                            onClick={() => (i === molecule.mapping ? undefined : setMapping(i))}
                            aria-current={i === molecule.mapping}
                            className={cx("w-[132px] overflow-hidden rounded-lg border text-left", FOCUS, i === molecule.mapping ? "border-accent" : "border-line hover:bg-raised")}
                          >
                            <MoleculeThumb molecule={{ ...molecule, beads: option.beads.map((b) => ({ ...b, shared: [], charge: 0 })) }} dark={dark} width={130} height={82} />
                            <span className="block border-t border-line px-2 py-1 text-[11px] text-muted">
                              {option.published ? "published" : option.probability !== null ? `${(100 * option.probability).toFixed(option.probability < 0.1 ? 1 : 0)}% likely` : "proposed"}
                              {i === molecule.mapping && " · in use"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}

                <Panel title="Does it still behave like the atoms?">
                  <Checks molecule={molecule} />
                </Panel>

                {notes.length > 0 && (
                  <Panel title="Worth knowing">
                    <ul className="space-y-1.5 px-4 py-3 text-[12px] text-muted">
                      {notes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>

              <div className="min-w-0 space-y-4">
                <Panel
                  title={panel === "beads" ? `${molecule.beads.length} beads` : "Files"}
                  action={
                    <div className="flex gap-1">
                      {(["beads", "files"] as const).map((p) => (
                        <button key={p} type="button" onClick={() => setPanel(p)} className={cx("rounded-md px-2 py-0.5 text-[12px]", FOCUS, panel === p ? "bg-raised text-ink" : "text-muted hover:text-ink")}>
                          {p === "beads" ? "Beads" : "Files"}
                        </button>
                      ))}
                    </div>
                  }
                >
                  {panel === "beads" ? (
                    <Beads molecule={molecule} dark={dark} selected={selected} onSelect={setSelected} onType={setType} onReset={resetType} />
                  ) : molecule.files ? (
                    <FileViewer files={molecule.files} stem={stem.toLowerCase()} onDownload={download} />
                  ) : (
                    <p className="px-4 py-3 text-[12.5px] text-muted">There are no files: this model came from the library, without positions. Open a structure file of the molecule to get a topology.</p>
                  )}
                </Panel>

                <Panel title="What the types mean">
                  <div className="px-4 py-3">
                    <p className="text-[12.5px] leading-relaxed text-muted">
                      {selected !== null && molecule.beads[selected] ? meaning(molecule.beads[selected].type) : "Pick a bead to read what its type stands for, or open the whole guide."}
                    </p>
                    <button type="button" onClick={() => setView("guide")} className={cx("mt-2 text-[12.5px] text-accent underline underline-offset-2", FOCUS)}>
                      All bead types
                    </button>
                  </div>
                </Panel>
              </div>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
