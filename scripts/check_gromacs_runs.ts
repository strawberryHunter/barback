/**
 * Real GROMACS stability check on 5 representative Barback molecules (ATP, cholesterol, caffeine, ibuprofen, aspirin).
 * Runs energy minimization + 20 ps MD (1000 steps at 20 fs) inside Barback's own generated run folder.
 *
 *   npx vite-node scripts/check_gromacs_runs.ts
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyze } from "../src/lib/analyze";
import { buildKit, FORCEFIELD_URL } from "../src/lib/kit";

const ROOT = new URL("../", import.meta.url).pathname;
const FF_CACHE = "/tmp/martini_v3.0.0.itp";
const WORK_DIR = "/tmp/barback-gmx-check";
const OUT_FILE = join(ROOT, "validation/gromacs-runs.json");
const GMX = process.env.GMX || "gmx";

const TARGETS = [
  { file: "ATP.pdb", label: "ATP" },
  { file: "cholesterol.sdf", label: "Cholesterol" },
  { file: "caffeine.pdb", label: "Caffeine" },
  { file: "ibuprofen.pdb", label: "Ibuprofen" },
  { file: "aspirin.sdf", label: "Aspirin" },
];

function runGmx(cwd: string, args: string[]): string {
  try {
    return execFileSync(GMX, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    throw new Error(`gmx ${args.join(" ")} failed in ${cwd}:\n${err.stderr ?? err.stdout ?? err.message}`);
  }
}

function getGmxVersion(): string {
  const out = execFileSync(GMX, ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const m = /GROMACS version:\s*(.+)/i.exec(out);
  return m ? m[1].trim() : "GROMACS";
}

function countLincsWarnings(logText: string): number {
  return (logText.match(/LINCS WARNING/gi) ?? []).length;
}

function parseEmLog(logText: string): { converged: boolean; steps: number; fmax: number | null } {
  const converged = /converged to Fmax/i.test(logText) || /converged to machine precision/i.test(logText);
  const stepsMatch = /converged .*? in (\d+) steps/i.exec(logText) ?? /Step\s*=\s*(\d+)/i.exec(logText);
  const fmaxMatch = /Maximum force\s*=\s*([0-9.eE+-]+)/.exec(logText);
  const fmax = fmaxMatch ? Number(Number(fmaxMatch[1]).toFixed(1)) : null;
  const steps = stepsMatch ? Number(stepsMatch[1]) : 0;
  return { converged, steps, fmax };
}

async function main() {
  if (!existsSync(FF_CACHE)) {
    console.log(`Downloading martini_v3.0.0.itp from ${FORCEFIELD_URL}...`);
    const res = await fetch(FORCEFIELD_URL);
    if (!res.ok) throw new Error(`Failed to fetch Martini 3.0.0 forcefield (${res.status})`);
    writeFileSync(FF_CACHE, await res.text());
  }
  const forcefield = readFileSync(FF_CACHE, "utf8");
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };
  const gmxVersion = getGmxVersion();
  console.log(`Using ${gmxVersion}`);

  rmSync(WORK_DIR, { recursive: true, force: true });
  mkdirSync(WORK_DIR, { recursive: true });

  const results = [];
  for (const target of TARGETS) {
    const pdbPath = join(ROOT, "public/example", target.file);
    const analysis = analyze(readFileSync(pdbPath, "utf8"), target.file);
    const mol = analysis.molecules[0];
    if (!mol.files) throw new Error(`${target.label} produced no files`);

    const stem = target.label.toLowerCase();
    const kit = buildKit({ stem, itp: mol.files.itp, gro: mol.files.gro, forcefield, version: pkg.version });
    const runDir = join(WORK_DIR, stem);
    mkdirSync(runDir, { recursive: true });
    for (const f of kit.files) {
      const baseName = f.name.split("/").pop()!;
      if (f.text !== undefined) writeFileSync(join(runDir, baseName), f.text);
    }

    console.log(`\n=== ${target.label} (${kit.beads} beads, ${kit.water} W, box ${kit.box.toFixed(2)} nm) ===`);
    runGmx(runDir, ["grompp", "-f", "em.mdp", "-c", "system.gro", "-p", "topol.top", "-o", "em.tpr", "-maxwarn", "1"]);
    runGmx(runDir, ["mdrun", "-deffnm", "em", "-ntmpi", "1", "-ntomp", "2"]);
    const emLog = readFileSync(join(runDir, "em.log"), "utf8");
    const em = parseEmLog(emLog);

    runGmx(runDir, ["grompp", "-f", "md.mdp", "-c", "em.gro", "-p", "topol.top", "-o", "md.tpr", "-maxwarn", "1"]);
    runGmx(runDir, ["mdrun", "-deffnm", "md", "-nsteps", "1000", "-ntmpi", "1", "-ntomp", "2"]);
    const mdLog = readFileSync(join(runDir, "md.log"), "utf8");
    const lincsWarnings = countLincsWarnings(emLog) + countLincsWarnings(mdLog);
    const mdFinished = /Finished mdrun/i.test(mdLog);

    const row = {
      molecule: target.label,
      beads: kit.beads,
      charge: kit.ions ? (kit.ions.name === "NA" ? -kit.ions.count : kit.ions.count) : 0,
      water: kit.water,
      boxNm: Number(kit.box.toFixed(2)),
      emConverged: em.converged,
      emSteps: em.steps,
      emFmax: em.fmax,
      mdSteps: 1000,
      mdPs: 20,
      mdFinished,
      lincsWarnings,
    };
    console.log(JSON.stringify(row));
    results.push(row);
  }

  const out = {
    gmxVersion,
    dtFs: 20,
    mdSteps: 1000,
    mdPs: 20,
    testedAt: new Date().toISOString().slice(0, 10),
    runs: results,
  };
  writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`\nWrote ${OUT_FILE}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
