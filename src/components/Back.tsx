/** The way back: a system of beads goes in, the atoms come out, checked and ready for GROMACS. Lengths are nm. */
import { ArrowRight, Check, CircleCheck, Copy, Download, Eye, Shuffle, TriangleAlert, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import account from "../data/provenance.json";
import type { Breakdown } from "../lib/backmap/check";
import { TARGETS, type Overview, type Target } from "../lib/backmap/job";
import { calledAs, checkLines, foundAt, verdict, wrongWith, type CheckLine } from "../lib/backmap/summary";
import { BACK_EXAMPLES, counted, headOf, kindCells, roleOf, slotOf, wasMoved, type Slot } from "../lib/backpage";
import type { Provenance } from "../lib/provenance";
import { zip } from "../lib/zip";
import { SceneView } from "./SceneView";
import { Button, cx, FOCUS, Panel, Pill } from "./ui";
import type { BackJob, Placed } from "./useBack";

const BACK_STATS = (account as Provenance).checks.backward;

/** lines of a written file the page shows; the rest is in the download */
const SHOWN_LINES = 120;

const many = (n: number) => n.toLocaleString("en-US");

/** What has to be brought, for the page before any file is there. */
const BRING: [what: string, says: string][] = [
  ["The beads", "One .gro file of the whole coarse-grained system, as GROMACS wrote it. Rectangular and triclinic boxes (dodecahedron, octahedron, hexagonal) work."],
  ["One copy of each molecule", "A structure with all its atoms: .pdb, .gro, .mol2 or .sdf. Water and ions of one atom need none."],
  ["Its map", "A .map file says which atoms each bead stands for. Barback writes one whenever it maps a molecule; backward reads the same format."],
  ["Its topology, if you have it", "With the .itp of the molecule the atoms come out in its order and topol.top includes it."],
];

const SLOTS: Record<Slot, { name: string; what: string; choose: string; holds: string }> = {
  cg: { name: "Beads (CG)", what: "The coarse-grained system: one .gro file with every bead, as GROMACS wrote it.", choose: "Choose the bead file", holds: "beads" },
  aa: {
    name: "Atoms (AA) and maps",
    what: "For each kind of molecule: one copy with all its atoms (.pdb, .gro, .mol2, .sdf), its .map, and its .itp if you have it.",
    choose: "Choose atoms and maps",
    holds: "atoms or a map",
  },
};

/**
 * The two places for the files of the way back, side by side: the beads, and the atoms with their maps. A file is
 * listed by what was read in it; one that was put in the other place is moved, and the place it was put in says so.
 */
function Slots({ job, isHeld, onChoose, size, put, onPut }: { job: BackJob; isHeld: boolean; onChoose: () => void; size: "large" | "strip"; /** where each file was put, by its name */ put: Record<string, Slot>; /** the files that come in next are put here */ onPut: (slot: Slot) => void }) {
  const [over, setOver] = useState<Slot | null>(null);

  const overview = job.isLooking ? null : job.overview;
  const listed = job.files.map(({ name }) => ({ name, role: roleOf(name, overview), put: put[name] }));
  return (
    <div className={cx("grid gap-3", size === "large" ? "sm:grid-cols-2" : "lg:grid-cols-2")}>
      {(["cg", "aa"] as const).map((slot, slotIdx) => {
        const here = listed.filter((file) => slotOf(file.role, file.put) === slot);
        const moved = listed.filter((file) => file.put === slot && wasMoved(file.role, file.put));
        return (
          <section
            key={slot}
            aria-label={SLOTS[slot].name}
            onDragOver={(e) => {
              if ([...e.dataTransfer.types].includes("Files")) setOver(slot);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={() => {
              // the page takes the files; this only remembers where they were let go
              onPut(slot);
              setOver(null);
            }}
            className={cx(
              "flex flex-col border border-dashed bg-paper transition-colors",
              size === "large" ? "card rounded-2xl p-6" : "rounded-lg p-3.5",
              over === slot ? "border-accent bg-accent/5" : isHeld ? "border-accent/60 bg-paper" : "border-ink/20 bg-paper hover:border-ink/40 hover:bg-side/50",
            )}
          >
            <div className="flex items-center gap-2.5">
              {size === "large" && <span className="font-mono text-[16px] text-muted">{String(slotIdx + 1).padStart(2, "0")}</span>}
              <h2 className={cx("font-semibold text-ink", size === "large" ? "text-[18px]" : "text-[17px]")}>{SLOTS[slot].name}</h2>
            </div>
            <p className="mt-1 text-[16px] leading-snug text-muted">{SLOTS[slot].what}</p>
            {here.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {here.map(({ name, role }) => (
                  <li
                    key={name}
                    className={cx("flex items-center gap-2 rounded-lg border py-1.5 pl-3 pr-1.5 text-[16px]", role.kind === "trouble" ? "border-warn/50 bg-warn/10 text-warn" : role.kind === "unused" ? "border-line bg-paper text-muted" : "border-line bg-paper text-ink")}
                  >
                    <span className="min-w-0 truncate font-medium" title={name}>
                      {name}
                    </span>
                    <span className={cx("min-w-0 flex-1 truncate", role.kind === "trouble" ? "text-warn" : "text-muted")} title={role.says}>
                      {role.kind === "trouble" ? `needs a look: ${role.says}` : role.says}
                    </span>
                    <button type="button" aria-label={`Take ${name} away`} title={`Take ${name} away`} onClick={() => job.remove(name)} className={cx("grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-raised hover:text-ink", FOCUS)}>
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {moved.map(({ name, role }) => (
              <p key={name} className="mt-2 text-[16px] leading-snug text-ink">
                <span className="font-medium">{name}</span> holds {SLOTS[slotOf(role, undefined)].holds}, so it is listed under {SLOTS[slotOf(role, undefined)].name}.
              </p>
            ))}
            <div className={cx("mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5", size === "large" ? "pt-5" : "pt-3")}>
              <button
                type="button"
                onClick={() => {
                  onPut(slot);
                  onChoose();
                }}
                className={cx("inline-flex h-9 items-center gap-2 rounded-md px-3.5 text-[16px] font-medium transition-colors", FOCUS, here.length ? "border border-line bg-paper text-ink hover:bg-raised" : "bg-ink text-paper hover:opacity-90")}
              >
                <Upload className="size-4" /> {here.length ? (slot === "cg" ? "Choose another" : "Add more") : SLOTS[slot].choose}
              </button>
              <span className="text-[16px] text-muted">{over === slot ? "Let go to put them here" : job.isLooking ? "Reading\u2026" : "or drop here"}</span>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** What was read in the files: the molecules that get atoms, the beads nobody knows, and what is wrong with a file. */
function Inputs({ overview }: { overview: Overview }) {
  const rows = overview.rows.filter((row) => row.molecules > 0 || !row.isBuiltIn);
  return (
    <div className="text-[16px]">
      {overview.beads ? (
        <p className="px-4 pt-3 text-ink">
          <span className="font-medium">{overview.beads.file}</span> <span className="text-muted">holds {counted(overview.beads.count, "bead")}.</span>
        </p>
      ) : (
        <p className="flex items-start gap-2 px-4 pt-3 text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          The structure of the beads is missing. Add the .gro file of the coarse-grained system.
        </p>
      )}

      {rows.length > 0 && (
        <table className="mt-2 w-full border-collapse">
          <thead>
            <tr className="text-left text-[16px] text-muted">
              <th className="px-4 py-1 font-normal">Molecule</th>
              <th className="px-2 py-1 text-right font-normal">In the system</th>
              <th className="px-4 py-1 text-right font-normal">Atoms each</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.name}-${row.isBuiltIn}`} className="border-t border-line align-top">
                <td className="px-4 py-1.5">
                  <span className="font-medium text-ink">{row.name}</span>
                  <span className="block text-[16px] leading-snug text-muted">{row.isBuiltIn ? "Barback knows it by itself" : row.files.join(", ")}</span>
                  {row.notes.map((note) => (
                    <span key={note} className="block text-[16px] leading-snug text-muted">
                      {note}
                    </span>
                  ))}
                </td>
                <td className="nums px-2 py-1.5 text-right text-ink">{many(row.molecules)}</td>
                <td className="nums px-4 py-1.5 text-right text-ink">{many(row.atoms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {overview.unknown.length > 0 && (
        <div className="mt-2 border-t border-line px-4 py-2.5">
          <p className="flex items-start gap-2 font-medium text-warn">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {counted(overview.left, "bead")} would be left without atoms
          </p>
          <ul className="mt-1.5 space-y-1 text-muted">
            {overview.unknown.map((u) => (
              <li key={`${u.residue}-${u.beads.join(" ")}`}>
                {many(u.count)} × residue <span className="font-medium text-ink">{u.residue || "without a name"}</span> with the beads {u.beads.slice(0, 8).join(" ")}
                {u.beads.length > 8 ? " …" : ""}: add its structure with all atoms and its .map.
              </li>
            ))}
          </ul>
        </div>
      )}

      {overview.troubles.length > 0 && (
        <div className="mt-2 border-t border-line px-4 py-2.5">
          <p className="font-medium text-warn">{overview.troubles.length === 1 ? "One file needs a look" : `${overview.troubles.length} files need a look`}</p>
          <ul className="mt-1.5 space-y-1.5 text-muted">
            {overview.troubles.map((t, i) => (
              <li key={`${t.file}-${i}`}>
                <span className="font-medium text-ink">{t.file}</span>: {t.why}
              </li>
            ))}
          </ul>
        </div>
      )}

      {overview.beads && (
        <p className="mt-2 border-t border-line px-4 py-2.5 text-muted">
          {overview.known > 0 ? (
            <>
              <span className="nums font-medium text-ink">{many(overview.known)}</span> of {counted(overview.beads.count, "bead")} get atoms: <span className="nums font-medium text-ink">{many(overview.atoms)}</span> atoms in all.
            </>
          ) : (
            "No bead of this structure is known yet, so there is nothing to place."
          )}
        </p>
      )}
    </div>
  );
}

function CheckRows({ lines }: { lines: CheckLine[] }) {
  return (
    <ul>
      {lines.map((line, i) => (
        <li key={line.what} className={cx("flex items-start gap-3 px-4 py-2.5", i > 0 && "border-t border-line")}>
          {line.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-label="fine" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-label="needs a look" />}
          <div className="min-w-0 text-[16px] leading-relaxed">
            <p className={cx("font-medium", line.ok ? "text-ink" : "text-warn")}>{line.what}</p>
            <p className="text-muted">{line.found.charAt(0).toUpperCase() + line.found.slice(1)}.</p>
            {!line.ok && <p className="mt-0.5 text-ink">{line.advice}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The same checks by molecule: a row for each name, then the molecules that are over a limit by themselves. Lengths are nm. */
function ByMolecule({ list, onShow }: { list: Breakdown; onShow: (molecule: number) => void }) {
  const head = "whitespace-nowrap px-1 py-2 text-right align-bottom font-normal text-muted";
  const cell = (over: boolean) => cx("nums whitespace-nowrap px-1 py-2 text-right align-top", over && "font-medium text-warn");
  return (
    <div className="text-[16px]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-[16px] leading-snug">
              <th scope="col" className="py-2 pl-4 pr-1 text-left align-bottom font-normal text-muted">
                Molecule
              </th>
              <th scope="col" className={head}>
                Count
              </th>
              <th scope="col" className={head}>
                Beads off,
                <br />
                nm
              </th>
              <th scope="col" className={head}>
                Bonds off,
                <br />
                nm
              </th>
              <th scope="col" className={head}>
                Wrong
                <br />
                hands
              </th>
              <th scope="col" className={head}>
                Turned
                <br />
                double bonds
              </th>
              <th scope="col" className={head}>
                Through
                <br />a ring
              </th>
              <th scope="col" className={head}>
                Closest
                <br />
                atoms, nm
              </th>
              <th scope="col" className="whitespace-nowrap py-2 pl-1 pr-4 text-right align-bottom font-normal text-muted">
                To look
                <br />
                at
              </th>
            </tr>
          </thead>
          <tbody>
            {list.kinds.map((kind) => {
              const row = kindCells(kind);
              return (
                <tr key={row.name} className="border-t border-line">
                  <th scope="row" className="whitespace-nowrap py-2 pl-4 pr-1 text-left align-top font-medium text-ink">
                    {row.name}
                  </th>
                  <td className={cell(false)}>{row.count}</td>
                  <td className={cell(row.over.beads)}>
                    {row.beads}
                    {row.beadsMost && <span className="block text-[16px] font-normal text-muted">{row.beadsMost}</span>}
                  </td>
                  <td className={cell(row.over.bonds)}>
                    {row.bonds}
                    {row.bondsMost && <span className="block text-[16px] font-normal text-muted">{row.bondsMost}</span>}
                  </td>
                  <td className={cell(row.over.hands)}>{row.hands}</td>
                  <td className={cell(row.over.doubles)}>{row.doubles}</td>
                  <td className={cell(row.over.threaded)}>{row.threaded}</td>
                  <td className={cell(row.over.closest)}>{row.closest}</td>
                  <td className={cx("nums whitespace-nowrap py-2 pl-1 pr-4 text-right align-top", row.look > 0 ? "font-medium text-warn" : "text-muted")}>{row.look > 0 ? many(row.look) : "none"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-2.5 text-[16px] leading-relaxed text-muted">
        Beads and bonds are root mean squares over all molecules of one name. Through a ring counts the molecules with a part in a bond that runs through a ring. A molecule is listed below when its own numbers are over the limits the whole system is judged by.
      </p>

      {list.flaggedInAll === 0 ? (
        <p className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-ink">
          <CircleCheck className="size-4 shrink-0 text-accent" aria-hidden />
          No molecule is over a limit by itself.
        </p>
      ) : (
        <div className="border-t border-line">
          <h3 className="flex items-center gap-2 px-4 pt-3 font-medium text-warn">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {list.flaggedInAll === 1 ? "1 molecule to look at" : `${many(list.flaggedInAll)} molecules to look at, the worst first`}
          </h3>
          <ul className="mt-1.5 max-h-[452px] overflow-y-auto">
            {list.flagged.map((one) => (
              <li key={one.molecule} className="flex items-start gap-3 border-t border-line px-4 py-2 first:border-t-0">
                <div className="min-w-0 flex-1 leading-relaxed">
                  <p>
                    <span className="font-medium text-ink">{calledAs(one)}</span> <span className="text-[16px] text-muted">{foundAt(one)} of atoms.gro</span>
                  </p>
                  <p className="text-ink">{wrongWith(one).replace(/^./, (first) => first.toUpperCase())}.</p>
                </div>
                <button
                  type="button"
                  onClick={() => onShow(one.molecule)}
                  aria-label={`Show ${calledAs(one)} in the picture`}
                  className={cx("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[16px] text-ink hover:bg-raised", FOCUS)}
                >
                  <Eye className="size-3.5" aria-hidden />
                  Show
                </button>
              </li>
            ))}
          </ul>
          {list.flaggedInAll > list.flagged.length && (
            <p className="border-t border-line px-4 py-2.5 text-[16px] text-muted">
              These are the first {many(list.flagged.length)} of {many(list.flaggedInAll)}.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** The written files, one at a time. A long one shows its first lines only. */
function Written({ files, onDownload }: { files: Record<string, string>; onDownload: (name: string, data: BlobPart, type?: string) => void }) {
  const names = Object.keys(files);
  const [open, setOpen] = useState(names[0]);
  const current = names.includes(open) ? open : names[0];
  const { head, more } = useMemo(() => headOf(files[current], SHOWN_LINES), [files, current]);
  return (
    <div>
      <div className="flex flex-wrap gap-1 border-b border-line px-2 py-1.5" role="tablist" aria-label="Files Barback wrote">
        {names.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={current === name} onClick={() => setOpen(name)} className={cx("rounded-md px-2 py-1 text-[16px]", FOCUS, current === name ? "bg-raised text-ink" : "text-muted hover:text-ink")}>
            {name}
          </button>
        ))}
      </div>
      <pre className="mx-3 mt-3 max-h-72 overflow-auto rounded-lg bg-side p-2.5 text-[16px] leading-[1.45] text-ink">{head}</pre>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
        <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => onDownload(current, files[current])}>
          Download {current}
        </Button>
        {more > 0 && <span className="text-[16px] text-muted">The first {SHOWN_LINES} lines; {many(more)} more are in the file.</span>}
      </div>
    </div>
  );
}

function RunIt({ placed }: { placed: Placed }) {
  const [copied, setCopied] = useState(false);
  const script = placed.built.files["relax.sh"] ?? "";
  const commands = script
    .split("\n")
    .filter((line) => line.startsWith("gmx "))
    .join("\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(commands);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (error) {
      // a browser that keeps the clipboard shut: the commands stay on the page to be selected by hand
      console.warn("the commands could not be copied:", error);
    }
  };
  return (
    <div className="px-4 py-3 text-[16px] leading-relaxed">
      {placed.built.open.length > 0 ? (
        <>
          <p className="flex items-start gap-2 font-medium text-warn">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            topol.top is not complete yet. GROMACS will ask for:
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-9 text-muted">
            {placed.built.open.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="flex items-start gap-2 text-ink">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-accent" />
          topol.top names a topology for every molecule.
        </p>
      )}
      <p className="mt-3 text-muted">Then, in the folder you downloaded, minimize and run 20 ps at {placed.temperature} K. relax.sh holds the same four lines.</p>
      <pre className="mt-2 overflow-x-auto rounded-lg bg-side p-2.5 text-[16px] leading-[1.5] text-ink">{commands}</pre>
      <button type="button" onClick={() => void copy()} className={cx("mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[16px] text-ink hover:bg-raised", FOCUS)}>
        {copied ? <Check className="size-3.5 text-accent" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy the commands"}
      </button>
    </div>
  );
}

export function Back({
  job,
  dark,
  isHeld,
  onChoose,
  onDownload,
}: {
  job: BackJob;
  dark: boolean;
  isHeld: boolean;
  onChoose: () => void;
  onDownload: (name: string, data: BlobPart, type?: string) => void;
}) {
  const { overview, placed, scene } = job;
  const lines = useMemo(() => (placed ? checkLines(placed.built.report) : []), [placed]);
  const wrong = lines.filter((line) => !line.ok).length;
  const toLookAt = placed?.built.molecules.flaggedInAll ?? 0;
  // the molecule the list asked the picture for; a new result forgets it
  const [shown, setShown] = useState<{ molecule: number; ask: number } | null>(null);
  useEffect(() => setShown(null), [placed]);
  // Where each file was put, by its name. It is kept here and not in the two places themselves, because they are drawn
  // anew when the first files arrive. The place that was pressed or dropped on last takes the files that come in next.
  const [put, setPut] = useState<Record<string, Slot>>({});
  const next = useRef<Slot | null>(null);
  useEffect(() => {
    const into = next.current;
    next.current = null;
    setPut((before) => {
      const names = new Set(job.files.map((file) => file.name));
      const after: Record<string, Slot> = {};
      for (const [name, slot] of Object.entries(before)) if (names.has(name)) after[name] = slot;
      if (into) for (const name of names) if (!(name in before)) after[name] = into;
      return after;
    });
  }, [job.files]);
  const onPut = (slot: Slot) => {
    next.current = slot;
  };
  const picture = useRef<HTMLDivElement>(null);
  const show = (molecule: number) => {
    setShown((before) => ({ molecule, ask: (before?.ask ?? 0) + 1 }));
    const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    picture.current?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  };
  // the one verdict the command line ends with as well: ok, look or nothing
  const is = overview && placed ? verdict(overview, placed.built) : null;
  const troubles = overview?.troubles.length ?? 0;
  const isPlacing = job.progress !== null;
  const canPlace = !!overview && overview.known > 0 && !job.isLooking && !isPlacing;
  const stem = (overview?.beads?.file ?? "atoms").replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "atoms";

  const everything = () => {
    if (!placed) return;
    onDownload(`${stem}_all_atoms.zip`, zip(Object.entries(placed.built.files).map(([name, text]) => ({ name: `${stem}_all_atoms/${name}`, text }))) as BlobPart, "application/zip");
  };

  if (!job.files.length)
    return (
      <div className="mx-auto w-full max-w-[1240px] px-5 py-9 sm:py-12">
        <div className="mb-4 inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-line/90 bg-paper/85 px-3 py-1 text-[16px] font-medium tracking-[0.04em] text-muted">
          <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
          <span className="font-mono uppercase">Backmapping · CG → AA · GROMACS</span>
        </div>
        <h1 className="font-display text-[48px] font-normal leading-[0.98] tracking-[-0.025em] text-ink sm:text-[64px]">
          Drop your beads, <em className="italic">get the atoms back</em>
        </h1>
        <p className="mt-3 max-w-[660px] text-[18px] leading-relaxed text-muted">
          Barback puts the atoms back on every bead of a Martini system, checks what it made for flipped centres, bonds through rings and atoms on top of each other, and writes the folder GROMACS needs.
        </p>

        {BACK_STATS && (
          <dl aria-label="Backmapping highlights" className="mt-7 grid gap-x-6 gap-y-5 border-y border-line/90 py-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line/90">
            <div className="flex flex-col-reverse justify-end sm:pr-7">
              <dt className="mt-1.5 text-[16px] leading-snug text-muted">
                Stereocentres kept right ({BACK_STATS.ours.centres - BACK_STATS.ours.flipped} / {BACK_STATS.ours.centres} vs {BACK_STATS.tool} {((100 * (BACK_STATS.theirs.centres - BACK_STATS.theirs.flipped)) / BACK_STATS.theirs.centres).toFixed(0)}%)
              </dt>
              <dd className="nums font-display text-[44px] font-normal leading-none tracking-[-0.02em] text-ink sm:text-[50px]">
                {((100 * (BACK_STATS.ours.centres - BACK_STATS.ours.flipped)) / BACK_STATS.ours.centres).toFixed(0)}%
              </dd>
            </div>
            <div className="flex flex-col-reverse justify-end sm:px-7">
              <dt className="mt-1.5 text-[16px] leading-snug text-muted">
                Mean heavy-atom RMSD across {BACK_STATS.asked} shapes ({BACK_STATS.tool}: {BACK_STATS.theirs.off.toFixed(3)} nm)
              </dt>
              <dd className="nums font-display text-[44px] font-normal leading-none tracking-[-0.02em] text-ink sm:text-[50px]">
                {BACK_STATS.ours.off.toFixed(3)} nm
              </dd>
            </div>
            <div className="flex flex-col-reverse justify-end sm:pl-7">
              <dt className="mt-1.5 text-[16px] leading-snug text-muted">
                Rectangular, dodecahedron, octahedron, and hexagonal boxes
              </dt>
              <dd className="font-display text-[44px] font-normal leading-none tracking-[-0.02em] text-ink sm:text-[50px]">
                Any box
              </dd>
            </div>
          </dl>
        )}

        <div className="mt-7">
          <Slots job={job} isHeld={isHeld} onChoose={onChoose} size="large" put={put} onPut={onPut} />
        </div>
        <p className="mt-3 text-[16px] text-muted">Dropped in the wrong place, or all at once anywhere on the page? Barback reads each file and puts it where it belongs.</p>
        {job.error && (
          <p role="alert" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-[17px] text-warn">
            {job.error}
          </p>
        )}

        <div className="mt-10 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[30px] font-normal leading-tight text-ink">Try an example</h2>
          <p className="text-[16px] text-muted">Runs end to end right in your browser.</p>
        </div>
        <ul className="mt-3 grid gap-3.5 sm:grid-cols-3">
          {BACK_EXAMPLES.map((example) => (
            <li key={example.key}>
              <button
                type="button"
                disabled={job.fetching !== null}
                onClick={() => void job.open(example)}
                className={cx("card group flex h-full w-full flex-col justify-between rounded-xl border border-line bg-paper p-4 text-left transition-colors hover:border-ink/35 hover:bg-side/50 disabled:opacity-40", FOCUS)}
              >
                <div>
                  <span className="block text-[17px] font-semibold text-ink">{job.fetching === example.key ? "Opening\u2026" : example.name}</span>
                  <span className="mt-1 block text-[16px] leading-snug text-muted">{example.what}</span>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-[16px] font-medium text-accent group-hover:underline group-hover:underline-offset-2">
                  Open example <ArrowRight className="size-3.5" />
                </span>
              </button>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 border-t border-line pt-7 text-[17px] font-semibold text-ink">What to bring</h2>
        <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {BRING.map(([what, says]) => (
            <div key={what}>
              <dt className="text-[17px] font-medium text-ink">{what}</dt>
              <dd className="mt-0.5 text-[16px] leading-relaxed text-muted">{says}</dd>
            </div>
          ))}
        </dl>
      </div>
    );

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1240px] px-5 py-7">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[18px] font-semibold text-ink">Beads to atoms</h1>
        {overview?.beads && <span className="text-[17px] text-muted">{overview.beads.file}</span>}
        <span className="flex-1" />
        <Button size="sm" variant="quiet" onClick={job.clear}>
          Start over
        </Button>
        {/* the span carries the reason: a disabled button takes no pointer events */}
        <span title={placed ? undefined : "Place the atoms first."}>
          <Button size="sm" variant="primary" icon={<Download className="size-3.5" />} onClick={everything} disabled={!placed}>
            Download the folder
          </Button>
        </span>
      </div>

      <div className="mt-3">
        <Slots job={job} isHeld={isHeld} onChoose={onChoose} size="strip" put={put} onPut={onPut} />
      </div>

      {job.error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[16px] text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {job.error}
        </p>
      )}

      {/* in one column the result comes first once there is one; before that, what was read and the button */}
      <div className="mt-4 flex min-w-0 flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="contents xl:block xl:min-w-0 xl:space-y-4">
          {placed && (
            <section className="order-1 rounded-xl border border-line bg-paper px-4 py-3.5 xl:order-none" aria-live="polite">
              <p className="text-[20px] font-semibold leading-tight text-ink sm:text-[24px]">
                <span className="nums">{many(overview?.known ?? 0)}</span> beads became <span className="nums">{many(placed.built.atoms)}</span> atoms
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[16px] text-muted">
                {is === "ok" ? <Pill tone="accent">all {lines.length} checks are fine</Pill> : wrong === 0 ? <Pill>all {lines.length} checks are fine</Pill> : <Pill tone="warn">{wrong === 1 ? "1 check needs" : `${wrong} checks need`} a look</Pill>}
                {toLookAt > 0 && <Pill tone="warn">{toLookAt === 1 ? "1 molecule needs" : `${many(toLookAt)} molecules need`} a look</Pill>}
                {placed.built.left > 0 && <Pill tone="warn">{counted(placed.built.left, "bead")} left without atoms</Pill>}
                {troubles > 0 && <Pill tone="warn">{troubles === 1 ? "1 file needs" : `${troubles} files need`} a look</Pill>}
                <span>
                  placed in {placed.ms < 1000 ? `${placed.ms} ms` : `${(placed.ms / 1000).toFixed(1)} s`}, named for {TARGETS[placed.target].label}, {placed.temperature} K{placed.seed > 1 ? `, start ${placed.seed}` : ""}
                </span>
              </div>
            </section>
          )}

          {scene && (
            <Panel className={cx(placed ? "order-2" : "order-3", "overflow-hidden xl:order-none")}>
              <div ref={picture}>
                <SceneView scene={scene} dark={dark} show={shown} />
              </div>
            </Panel>
          )}

          {placed && (
            <Panel title="Is it fit to simulate?" className="order-3 xl:order-none">
              <CheckRows lines={lines} />
            </Panel>
          )}

          {placed && (
            <Panel title="Molecule by molecule" className="order-3 overflow-hidden xl:order-none">
              <ByMolecule list={placed.built.molecules} onShow={show} />
            </Panel>
          )}

          {placed && (
            <Panel title="Run it in GROMACS" className="order-4 xl:order-none">
              <RunIt placed={placed} />
            </Panel>
          )}
        </div>

        <div className="contents xl:block xl:min-w-0 xl:space-y-4">
          <Panel title="What Barback read" className={cx(placed ? "order-6" : "order-1", "xl:order-none")}>
            {overview ? <Inputs overview={overview} /> : <p className="px-4 py-3 text-[16px] text-muted">{job.isLooking ? "Reading the files\u2026" : "Nothing was read."}</p>}
          </Panel>

          <Panel title={placed ? "Place them again" : "Place the atoms"} className={cx(placed ? "order-7" : "order-2", "xl:order-none")}>
            <div className="space-y-3 px-4 py-3 text-[16px]">
              <label className="block">
                <span className="text-muted">Force field the names are for</span>
                <select value={job.target} onChange={(e) => job.setTarget(e.target.value as Target)} disabled={isPlacing} className={cx("mt-1 block h-9 w-full rounded-lg border border-line bg-paper px-2 text-[17px] text-ink", FOCUS)}>
                  {(Object.keys(TARGETS) as Target[]).map((key) => (
                    <option key={key} value={key}>
                      {TARGETS[key].label}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[16px] leading-snug text-muted">{TARGETS[job.target].says}</span>
              </label>
              <label className="block">
                <span className="text-muted">Temperature of the first short run, in K</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={1999}
                  step={1}
                  value={job.temperature}
                  disabled={isPlacing}
                  onChange={(e) => {
                    const kelvin = Number(e.target.value);
                    if (kelvin > 0 && kelvin < 2000) job.setTemperature(kelvin);
                  }}
                  className={cx("nums mt-1 block h-9 w-28 rounded-lg border border-line bg-paper px-2 text-[17px] text-ink", FOCUS)}
                />
              </label>

              {isPlacing ? (
                <div role="status" aria-live="polite">
                  <div className="flex items-baseline justify-between text-ink">
                    <span>Placing {many(overview?.atoms ?? 0)} atoms…</span>
                    <span className="nums">{Math.round(100 * (job.progress ?? 0))}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-raised">
                    <div className="h-full rounded-full bg-ink transition-[width] duration-150" style={{ width: `${Math.round(100 * (job.progress ?? 0))}%` }} />
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" onClick={job.place} disabled={!canPlace}>
                    {placed ? "Place again" : overview && overview.known > 0 ? `Place ${many(overview.atoms)} atoms` : "Place the atoms"}
                  </Button>
                  {placed && (
                    <Button icon={<Shuffle className="size-3.5" />} onClick={job.another} disabled={!canPlace} title="Starts the atoms from other places inside their beads. Worth a try when a check needs a look.">
                      Another start
                    </Button>
                  )}
                </div>
              )}
              {!placed && !isPlacing && overview && overview.known > 0 && overview.left > 0 && <p className="text-[16px] leading-snug text-muted">The beads nobody knows are left out of atoms.gro and of topol.top.</p>}
            </div>
          </Panel>

          {placed && (
            <Panel title="The folder" className="order-5 xl:order-none">
              <Written files={placed.built.files} onDownload={onDownload} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
