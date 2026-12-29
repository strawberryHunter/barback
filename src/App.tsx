import { AlertTriangle, Check, Download, ExternalLink, FileText, Film, FolderOpen, Menu, Play, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Back } from "./components/Back";
import { Beads } from "./components/Beads";
import { Checks } from "./components/Checks";
import { FileViewer } from "./components/Files";
import { Guide } from "./components/Guide";
import { Models } from "./components/Models";
import { Bonded } from "./components/Bonded";
import { Landing } from "./components/Landing";
import { SceneView } from "./components/SceneView";
import { Benchmark, Built, Checked, Sources } from "./components/Standing";
import { Sidebar, Wordmark, type OpenFile, type View } from "./components/Sidebar";
import { MoleculeThumb, Structure } from "./components/Structure";
import { Button, cx, FOCUS, Formula, IconButton, manyWays, Panel, Pill } from "./components/ui";
import { useBack } from "./components/useBack";
import type { Analysis, Choice } from "./lib/analyze";
import { BACK_ACCEPT, meantForBack } from "./lib/backpage";
import { explainType } from "./lib/guide";
import { buildKit, FORCEFIELD_URL, type Kit } from "./lib/kit";
import type { CatalogueEntry } from "./lib/library";
import { moleculeToScene } from "./lib/moleculeScene";
import { pasted } from "./lib/paste";
import { fetchStructure } from "./lib/pubchem";
import { report } from "./lib/report";
import { beadName } from "./lib/writers";
import { zip } from "./lib/zip";
import { useTheme } from "./theme";
import { analyzeFile, analyzeModel, askCatalogue, renderFilm, warmUp } from "./worker/client";

const ALTERNATIVES = 6;

/** The particle file of Martini 3.0.0, fetched from its public repository the first time a run folder is asked for. */
let forcefield: Promise<string> | null = null;
function martini3(): Promise<string> {
  forcefield ??= fetch(FORCEFIELD_URL)
    .then(async (answer) => {
      if (!answer.ok) throw new Error(`the Martini 3 force field could not be fetched from GitHub (it answered ${answer.status})`);
      return answer.text();
    })
    .catch((error: unknown) => {
      forcefield = null; // the next press tries again
      throw error instanceof TypeError ? new Error("the Martini 3 force field could not be fetched from GitHub: is this machine online?") : error;
    });
  return forcefield;
}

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
  /** an atomistic trajectory of the file's atoms, given for the bond lengths and angles */
  trajectory?: { text: string; filename: string; temperature: number };
}

/** What the side of a molecule's page shows, one at a time. */
type Tab = "beads" | "checks" | "bonded" | "files";
const TABS: { tab: Tab; name: string }[] = [
  { tab: "beads", name: "Beads" },
  { tab: "checks", name: "Checks" },
  { tab: "bonded", name: "Bonds" },
  { tab: "files", name: "Files" },
];

/** The two ways of working, as the switch on top names them. */
export const WAYS: { view: View; name: string; short: string }[] = [
  { view: "molecule", name: "Atoms \u2192 Martini 3", short: "Atoms \u2192 beads" },
  { view: "back", name: "Beads \u2192 atoms", short: "Beads \u2192 atoms" },
];

/** A screen wide enough for the side list to stand beside the work. */
const wide = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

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
  const [view, setView] = useState<View>("molecule");
  const back = useBack();
  /** files are being dragged over the page: every place that takes them lights up */
  const [isHeld, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filming, setFilming] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [catalogue, setCatalogue] = useState<{ models: CatalogueEntry[]; counts: Record<string, number> }>({ models: [], counts: {} });
  const [drawer, setDrawer] = useState(false);
  /** the side is folded away on a wide screen */
  const [folded, setFolded] = useState(false);
  const [panel, setPanel] = useState<Tab>("beads");
  const [structView, setStructView] = useState<"2d" | "3d">("2d");
  const picker = useRef<HTMLInputElement>(null);
  const work = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  /** the run folder: being written, and what the last one held */
  const [kit, setKit] = useState<{ busy: boolean; done: Kit | null }>({ busy: false, done: null });
  /** one pasted line, handed to the name box: it is shown there and sent only when the person says so */
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);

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

  /** A molecule by its name or its SMILES string: PubChem sends the atoms in 3D, and the file is read as any other. */
  const lookup = useCallback(
    async (query: string) => {
      setBusy(true);
      setError(null);
      setView("molecule");
      setDrawer(false);
      try {
        const found = await fetchStructure(query, (url, init) => fetch(url, init));
        const title = found.title.replace(/[^\w .,'+()-]/g, "").trim().slice(0, 60) || "molecule";
        // the first line of an SDF file is the name of the molecule; PubChem writes its number there
        await openText(found.sdf.replace(/^[^\n]*/, title), `${title}.sdf`);
      } catch (e) {
        setError(e instanceof TypeError ? "PubChem could not be reached: is this machine online?" : e instanceof Error ? e.message : String(e));
        setBusy(false);
      }
    },
    [openText],
  );

  // Text pasted on the page, outside a field: a structure file is opened here and now, which sends nothing anywhere;
  // one line may be a name or a SMILES string, which would go to PubChem, so it is only put in the name box.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (view === "back" || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const what = pasted(text);
      if (!what) return;
      e.preventDefault();
      if (what.kind === "file") void openText(text, what.filename);
      else setSeed((before) => ({ text: what.query, n: (before?.n ?? 0) + 1 }));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [view, openText]);

  /** Files that were dropped or chosen go to the way that is open; a .map file is only read on the way back, so it leads there. */
  const { add: addToBack } = back;
  const takeFiles = useCallback(
    async (list: FileList | null) => {
      const files = [...(list ?? [])];
      if (!files.length) return;
      if (view === "back" || meantForBack(files.map((file) => file.name))) {
        setView("back");
        setDrawer(false);
        try {
          addToBack(await Promise.all(files.map(async (file) => ({ name: file.name, text: await file.text() }))));
        } catch (e) {
          setError(`A file could not be read: ${e instanceof Error ? e.message : String(e)}`);
        }
        return;
      }
      for (const file of files.slice(0, 8)) await openText(await file.text(), file.name);
    },
    [view, addToBack, openText],
  );

  useEffect(() => {
    // dragenter and dragleave come in pairs for every element the pointer crosses: only the count tells when it has left the page
    let inside = 0;
    const carriesFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const enter = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      inside++;
      setHeld(true);
    };
    const leave = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      inside = Math.max(0, inside - 1);
      if (inside === 0) setHeld(false);
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      inside = 0;
      setHeld(false);
      void takeFiles(e.dataTransfer?.files ?? null);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [takeFiles]);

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
          current.source.kind === "file" ? await analyzeFile(current.source.text, current.source.filename, { alternatives: ALTERNATIVES, choices, trajectory: current.trajectory }) : await analyzeModel(current.source.key, choices);
        setOpened((list) => list.map((o) => (o.id === current.id ? { ...o, analysis, choices } : o)));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [current, which],
  );

  /** Reads an atomistic trajectory and asks the worker for the bond lengths and angles over it. */
  const measure = useCallback(
    async (file: File, temperature: number) => {
      if (!current || current.source.kind !== "file") return;
      setBusy(true);
      setError(null);
      try {
        const trajectory = { text: await file.text(), filename: file.name, temperature };
        const analysis = await analyzeFile(current.source.text, current.source.filename, { alternatives: ALTERNATIVES, choices: current.choices, trajectory });
        setOpened((list) => list.map((o) => (o.id === current.id ? { ...o, analysis, trajectory } : o)));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [current],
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

  /** The molecule in a box of Martini 3 water, with everything GROMACS needs to run it, as one zip file. */
  const runFolder = useCallback(async () => {
    if (!molecule?.files) return;
    setKit({ busy: true, done: null });
    setError(null);
    try {
      const built = buildKit({ stem, itp: molecule.files.itp, gro: molecule.files.gro, forcefield: await martini3(), version: __APP_VERSION__ });
      download(`${built.folder}.zip`, zip(built.files), "application/zip");
      setKit({ busy: false, done: built });
    } catch (e) {
      setKit({ busy: false, done: null });
      setError(`The run folder was not written: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [molecule, stem]);
  // what was said about the last run folder belongs to the molecule it was made of
  useEffect(() => setKit((before) => (before.done ? { busy: false, done: null } : before)), [molecule]);
  // another molecule or another screen starts at its top, not where the last one was left
  // (braces: newer browsers hand a promise back from scrollTo, and an effect may only return a function)
  useEffect(() => {
    work.current?.scrollTo(0, 0);
  }, [view, active?.file, active?.molecule]);

  /** The beads and the map Barback just wrote, with the file they came from, go to the way back: the round trip. */
  const { replace: replaceBack } = back;
  const source = current?.source;
  const roundTrip = useMemo(() => {
    // the way back wants one molecule in a structure file whose atoms have names
    if (!current || !molecule?.files || source?.kind !== "file" || current.analysis.molecules.length !== 1 || !/\.(pdb|gro|mol2)$/i.test(source.filename)) return null;
    const { gro, map } = molecule.files;
    const { text, filename } = source;
    return () => {
      replaceBack([{ name: `${stem}_cg.gro`, text: gro }, { name: filename, text }, { name: `${stem}_mapping.map`, text: map }], true);
      setView("back");
    };
  }, [current, molecule, source, stem, replaceBack]);

  // a way of cutting the molecule that is all but impossible is not worth a thumbnail
  const worth = (molecule?.mappings ?? []).map((option, i) => ({ option, i })).filter(({ option, i }) => i === molecule?.mapping || option.probability === null || option.probability >= 0.005);
  const sidebarFiles: OpenFile[] = useMemo(() => opened.map((o) => ({ id: o.id, title: o.title, molecules: o.analysis.molecules })), [opened]);
  const notes = current ? [...current.analysis.file.notes, ...(molecule?.notes ?? [])] : [];
  const scene3d = useMemo(() => (molecule ? moleculeToScene(molecule) : null), [molecule]);
  useEffect(() => {
    setStructView("2d");
  }, [active?.file, active?.molecule]);

  const sidebar = (
    <Sidebar
      files={sidebarFiles}
      active={active}
      onLookup={(query) => void lookup(query)}
      busy={busy}
      seed={seed}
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
      <input
        ref={picker}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void takeFiles(e.target.files);
          // the same file can be chosen again
          e.target.value = "";
        }}
        accept={view === "back" ? BACK_ACCEPT : ".pdb,.ent,.gro,.itp,.top,.xyz,.mol,.sdf,.mol2,.map"}
      />
      <a
        href="#work"
        className={`sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-on-accent ${FOCUS}`}
      >
        Skip the list of models
      </a>

      <aside className={cx("hidden w-[252px] shrink-0 border-r border-line bg-side", !folded && "lg:block")}>{sidebar}</aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close the menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[88vw] border-r border-line bg-side">
            <IconButton label="Close the menu" onClick={() => setDrawer(false)} className="absolute right-1.5 top-2">
              <X className="size-4" />
            </IconButton>
            {sidebar}
          </aside>
        </div>
      )}

      <div id="work" ref={work} tabIndex={-1} className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-canvas focus:outline-none">
        <header className="sticky top-0 z-20 grid h-12 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-line/80 bg-paper/90 px-3 backdrop-blur sm:grid-cols-[1fr_auto_1fr]">
          <div className="flex min-w-0 items-center gap-2">
            <IconButton label={wide() && !folded ? "Hide the side list" : "Show the side list"} onClick={() => (wide() ? setFolded((f) => !f) : setDrawer(true))} className="size-7">
              <Menu className="size-4" />
            </IconButton>
            <Wordmark className={cx("hidden text-[17px] sm:inline-flex", !folded && "lg:hidden")} />
          </div>
          <div role="group" aria-label="What to do" className="flex justify-self-center rounded-lg border border-line bg-side p-0.5">
            {WAYS.map((way) => (
              <button
                key={way.view}
                type="button"
                aria-pressed={view === way.view}
                onClick={() => {
                  setView(way.view);
                  setDrawer(false);
                }}
                className={cx("whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors sm:px-3.5", FOCUS, view === way.view ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-ink")}
              >
                <span className="sm:hidden">{way.short}</span>
                <span className="hidden sm:inline">{way.name}</span>
              </button>
            ))}
          </div>
          <div className="flex min-w-0 items-center justify-end gap-2">
            <span className="hidden truncate text-[12.5px] text-muted sm:inline" aria-live="polite">
              {busy ? "working\u2026" : ""}
            </span>
            {/* the first screen and the way back have places to drop files of their own; with a molecule open this is the one way to open the next */}
            {view === "molecule" && current && (
              <>
                <Button size="sm" className="hidden sm:inline-flex" icon={<FolderOpen className="size-3.5" />} onClick={() => picker.current?.click()} title="Open another structure file. Dropping it anywhere on the page does the same.">
                  Open a file
                </Button>
                <IconButton label="Open a file" className="size-8 border border-line sm:hidden" onClick={() => picker.current?.click()}>
                  <FolderOpen className="size-3.5" />
                </IconButton>
              </>
            )}
          </div>
        </header>

        {view === "guide" ? (
          <main className="mx-auto w-full max-w-[1160px] px-5 py-6">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Bead types</h1>
            <p className="mb-5 mt-1 text-[14px] text-muted">What a bead is, how to read its type, and which chemical groups the published models give each type.</p>
            <Guide counts={catalogue.counts} dark={dark} beads={molecule ? molecule.beads.map((b, k) => ({ type: b.type, name: beadName(b, k, molecule.chem) })) : []} />
          </main>
        ) : view === "models" ? (
          <main className="mx-auto w-full min-w-0 max-w-[1160px] px-5 py-6">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Models and validation</h1>
            <p className="mb-5 mt-1 text-[14px] text-muted">How Barback performs against Auto-MartiniM3, what it learned from, and what it was checked against.</p>
            <div className="space-y-8">
              <Benchmark />
              <Built />
              <Checked />
              <Sources />
            </div>
            <h2 className="mb-3 mt-10 text-[18px] font-semibold tracking-[-0.015em] text-ink">In full</h2>
            <Models />
          </main>
        ) : view === "back" ? (
          <main className="min-w-0">
            <Back job={back} dark={dark} isHeld={isHeld} onChoose={() => picker.current?.click()} onDownload={download} />
          </main>
        ) : !current || !molecule ? (
          <main className="min-w-0">
            <Landing onOpenFiles={() => picker.current?.click()} onExample={(f) => void example(f)} onLookup={(query) => void lookup(query)} seed={seed} onBack={() => setView("back")} onModels={() => setView("models")} busy={busy} isHeld={isHeld} error={error} dark={dark} />
          </main>
        ) : (
          <main className="mx-auto w-full min-w-0 max-w-[1480px] px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
              <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">{molecule.name}</h1>
              <Formula text={molecule.formula} />
              {molecule.origin === "published" ? <Pill tone="accent">published model{molecule.match ? ` · ${molecule.match.id}` : ""}</Pill> : <Pill>worked out here</Pill>}
              {current.analysis.molecules.length > 1 && (
                <label className="text-[13px] text-muted">
                  <span className="sr-only">Molecule in this file</span>
                  <select
                    value={which}
                    onChange={(e) => {
                      setActive({ file: current.id, molecule: Number(e.target.value) });
                      setSelected(null);
                    }}
                    className={cx("h-8 rounded-lg border border-line bg-paper px-2 text-[13px] text-ink", FOCUS)}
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
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <span title={molecule.files ? "The molecule in a box of Martini 3 water, with the topology, the run settings and a script: unzip it and run." : "The run folder needs atom positions. Open a structure file of this molecule to get one."}>
                  <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} onClick={() => void runFolder()} disabled={!molecule.files || kit.busy}>
                    {kit.busy ? "Getting force field\u2026" : "GROMACS run folder"}
                  </Button>
                </span>
                {/* the span carries the reason: a disabled button takes no pointer events, so it cannot hold the title itself */}
                <span title={molecule.files ? undefined : "The files need atom positions. Open a structure file of this molecule to write them."}>
                  <Button size="sm" icon={<Download className="size-3.5" />} onClick={everything} disabled={!molecule.files}>
                    Model files
                  </Button>
                </span>
                {roundTrip && (
                  <Button size="sm" icon={<Undo2 className="size-3.5" />} onClick={roundTrip} title="Takes these beads and this mapping to the other way, and puts the atoms back on them.">
                    Back to atoms
                  </Button>
                )}
                <Button size="sm" icon={<FileText className="size-3.5" />} onClick={paper} title="This molecule on paper: the mapping, the bead types and the checks, as a PDF file.">
                  <span className="xl:hidden">Report</span>
                  <span className="hidden xl:inline">PDF report</span>
                </Button>
                {filming === null ? (
                  <IconButton label="Film: the mapping as a short video file" className="size-8 border border-line bg-paper" onClick={() => void movie()} disabled={!molecule.beads.length}>
                    <Film className="size-3.5" />
                  </IconButton>
                ) : (
                  <span className="nums font-mono text-[12px] text-muted" aria-live="polite">
                    Filming {Math.round(filming * 100)}%
                  </span>
                )}
              </div>
            </div>

            <p className="mt-1 text-[13px] text-muted">
              {molecule.origin === "published"
                ? `The mapping and the bead types are those of the published topology. ${molecule.match?.cite ?? ""}`
                : `The most likely of ${manyWays(molecule.covers)} ways to cut this molecule into beads.`}{" "}
              {molecule.match?.topology && (
                <a href={molecule.match.topology} target="_blank" rel="noreferrer" className={cx("inline-flex items-center gap-1 text-accent underline underline-offset-2", FOCUS)}>
                  published topology <ExternalLink className="size-3" />
                </a>
              )}
            </p>

            {kit.done && (
              <p role="status" className="mt-3 flex items-start gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-[13px] leading-relaxed text-ink">
                <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                <span>
                  <span className="font-semibold">{kit.done.folder}.zip is in your downloads.</span> It holds one {kit.done.molecule} in {kit.done.water.toLocaleString("en-US")} water beads
                  {kit.done.ions && `, ${kit.done.ions.count} ${kit.done.ions.name === "NA" ? "sodium" : "chloride"} ${kit.done.ions.count === 1 ? "ion" : "ions"} to balance its charge`}, a box of{" "}
                  {kit.done.box.toFixed(1)} nm, the topology, the run settings of Martini 3 and the {kit.done.types} particle types it needs. Unzip it and run{" "}
                  <code className="rounded bg-raised px-1.5 py-0.5 font-mono text-[12px]">bash run.sh</code> where GROMACS 2021 or newer is.
                </span>
              </p>
            )}

            {error && (
              <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px] text-warn">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {error}
              </p>
            )}

            {molecule.kind !== "molecule" && (
              <p className="mt-3 flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px] text-warn">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                This part of the file is {molecule.kind === "polymer" ? "a protein or a nucleic acid: map it with martinize2" : "water or an ion, which Martini 3 already has a model for"}.
              </p>
            )}

            <div className={cx("mt-4 grid min-w-0 gap-4", folded ? "lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]" : "xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]")}>
              <div className={cx("contents", folded ? "lg:sticky lg:top-[60px] lg:block lg:min-w-0 lg:space-y-4 lg:self-start" : "xl:sticky xl:top-[60px] xl:block xl:min-w-0 xl:space-y-4 xl:self-start")}>
                <Panel className="order-1 min-w-0 overflow-hidden">
                  {scene3d && (
                    <div className="flex items-center justify-between gap-2 border-b border-line/80 bg-side/50 px-3 py-1.5">
                      <span className="text-[12px] font-medium text-muted">Structure view</span>
                      <div role="group" aria-label="Structure view mode" className="inline-flex rounded-md border border-line bg-paper p-0.5">
                        <button
                          type="button"
                          aria-pressed={structView === "2d"}
                          onClick={() => setStructView("2d")}
                          className={cx("rounded px-2.5 py-0.5 text-[12px] font-medium transition-colors", FOCUS, structView === "2d" ? "bg-accent text-on-accent" : "text-muted hover:text-ink")}
                        >
                          2D Map
                        </button>
                        <button
                          type="button"
                          aria-pressed={structView === "3d"}
                          onClick={() => setStructView("3d")}
                          className={cx("rounded px-2.5 py-0.5 text-[12px] font-medium transition-colors", FOCUS, structView === "3d" ? "bg-accent text-on-accent" : "text-muted hover:text-ink")}
                        >
                          3D Beads
                        </button>
                      </div>
                    </div>
                  )}
                  {structView === "3d" && scene3d ? (
                    <SceneView scene={scene3d} dark={dark} />
                  ) : (
                    <>
                      <div className="px-2 py-2">
                        <Structure molecule={molecule} dark={dark} selected={selected} onSelect={setSelected} sites={molecule.sites} />
                      </div>
                      <p className="border-t border-line px-4 py-2 text-[12px] text-muted">
                        {molecule.xyz.length ? "Drawn from the bonds, as a chemist draws them; the numbers below come from the positions in your file." : "This model came from the library, so there are no positions to measure."}
                        {molecule.sites.length > 0 && " A dashed ring marks a bead whose place follows from the beads it is joined to."}
                      </p>
                    </>
                  )}
                </Panel>

                {worth.length > 1 && (
                  <Panel title="Ways to cut it" className="order-3 min-w-0">
                    <ul className="flex gap-2 overflow-x-auto px-3 py-3">
                      {worth.map(({ option, i }) => (
                        <li key={i}>
                          <button
                            type="button"
                            onClick={() => (i === molecule.mapping ? undefined : setMapping(i))}
                            aria-current={i === molecule.mapping}
                            className={cx("w-[124px] overflow-hidden rounded-lg border text-left transition-colors", FOCUS, i === molecule.mapping ? "border-accent bg-accent/[0.04]" : "border-line hover:bg-raised")}
                          >
                            <MoleculeThumb molecule={{ ...molecule, beads: option.beads.map((b) => ({ ...b, shared: [], charge: 0 })) }} dark={dark} width={122} height={76} />
                            <span className="nums block border-t border-line px-2 py-1 text-[11.5px] text-muted">
                              {option.published ? "published" : option.probability !== null ? `${(100 * option.probability).toFixed(option.probability < 0.1 ? 1 : 0)}% likely` : "proposed"}
                              {i === molecule.mapping && " · in use"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}

                {notes.length > 0 && (
                  <Panel title="Worth knowing" className="order-4 min-w-0">
                    <ul className="space-y-1.5 px-4 py-3 text-[12.5px] text-muted">
                      {notes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>

              <div className="order-2 min-w-0">
                <Panel>
                  <div role="tablist" aria-label="About this molecule" className="flex gap-1 border-b border-line bg-side/40 px-2 py-1.5">
                    {TABS.map(({ tab, name }) => (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={panel === tab}
                        onClick={() => setPanel(tab)}
                        className={cx("flex-1 rounded-md px-2 py-1 text-[13px] font-medium transition-colors", FOCUS, panel === tab ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:bg-raised hover:text-ink")}
                      >
                        {tab === "beads" ? `${molecule.beads.length} ${name.toLowerCase()}` : name}
                      </button>
                    ))}
                  </div>
                  {panel === "beads" ? (
                    <>
                      <Beads molecule={molecule} dark={dark} selected={selected} onSelect={setSelected} onType={setType} onReset={resetType} />
                      <div className="border-t border-line px-4 py-3">
                        <p className="text-[12.5px] leading-relaxed text-muted">
                          {selected !== null && molecule.beads[selected] ? meaning(molecule.beads[selected].type) : "Pick a bead to read what its type stands for, or open the whole guide."}
                        </p>
                        <button type="button" onClick={() => setView("guide")} className={cx("mt-2 text-[12.5px] font-medium text-accent underline underline-offset-2", FOCUS)}>
                          All bead types
                        </button>
                      </div>
                    </>
                  ) : panel === "checks" ? (
                    <Checks molecule={molecule} />
                  ) : panel === "bonded" ? (
                    <Bonded molecule={molecule} canAsk={current?.source.kind === "file" && molecule.files !== null} busy={busy} onTrajectory={(file, temperature) => void measure(file, temperature)} onDownload={(itp) => download(`${stemOf(molecule.name)}_cg_measured.itp`, itp)} />
                  ) : molecule.files ? (
                    <FileViewer files={molecule.files} stem={stem.toLowerCase()} onDownload={download} />
                  ) : (
                    <p className="px-4 py-3 text-[13px] text-muted">There are no files: this model came from the library, without positions. Open a structure file of the molecule to get them.</p>
                  )}
                </Panel>
              </div>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
