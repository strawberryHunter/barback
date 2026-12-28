/**
 * A folder that runs in GROMACS as it is: the coarse-grained molecule in a box of Martini 3 water, neutralised with
 * ions when it carries a charge, the topology, the particle types it needs out of the Martini 3 force field, the run
 * settings of the Martini 3 example file, and a script that calls GROMACS three times.
 *
 * Lengths are nm, times ps, energies kJ/mol, temperatures K, pressures bar.
 */
import type { ZipEntry } from "./zip";

export type Point3 = [number, number, number];

/** Where the force field is read from: the Martini 3.0.0 particle file of the Marrink lab, at a fixed commit. */
export const FORCEFIELD_COMMIT = "784591ebdc91d762ed4df986c4650546c938f776";
export const FORCEFIELD_URL = `https://raw.githubusercontent.com/marrink-lab/martini-forcefields/${FORCEFIELD_COMMIT}/martini_forcefields/regular/v3.0.0/gmx_files/martini_v3.0.0.itp`;

/** What a topology says that the box needs: the name to list under [ molecules ], the particle types, the charge. */
export interface TopologyFacts {
  name: string;
  types: string[];
  /** sum of the charges of all particles, in e */
  charge: number;
  atoms: number;
}

/** The lines of a GROMACS file without comments and blank lines, each with the section it stands in. */
function* sectionLines(text: string): Generator<{ section: string; fields: string[] }> {
  let section = "";
  for (const raw of text.split("\n")) {
    const line = raw.split(";")[0].trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      section = line.replace(/[[\]\s]/g, "");
      continue;
    }
    yield { section, fields: line.split(/\s+/) };
  }
}

/** Reads the one molecule of a topology file: its name, the types of its particles and its total charge. */
export function readTopology(itp: string): TopologyFacts {
  let name = "";
  const types: string[] = [];
  let charge = 0;
  let molecules = 0;
  for (const { section, fields } of sectionLines(itp)) {
    if (section === "moleculetype") {
      molecules++;
      name = fields[0];
    } else if (section === "atoms") {
      if (fields.length < 7) throw new Error(`a line under [ atoms ] has ${fields.length} fields where 7 are needed: ${fields.join(" ")}`);
      const q = Number(fields[6]);
      if (!Number.isFinite(q)) throw new Error(`the charge of particle ${fields[0]} is not a number: ${fields[6]}`);
      types.push(fields[1]);
      charge += q;
    }
  }
  if (molecules !== 1) throw new Error(`the topology holds ${molecules} molecules where one is needed`);
  if (!types.length) throw new Error(`the molecule ${name} has no particles under [ atoms ]`);
  return { name, types, charge, atoms: types.length };
}

export interface GroAtom {
  residue: string;
  atom: string;
  at: Point3;
}

/** Reads the particles of a .gro file: residue name, particle name and place in nm. */
export function readGro(gro: string): GroAtom[] {
  const lines = gro.split("\n");
  const count = Number(lines[1]?.trim());
  if (!Number.isInteger(count) || count < 1) throw new Error(`the second line of a .gro file is the number of particles, not "${lines[1] ?? ""}"`);
  if (lines.length < count + 3) throw new Error(`the .gro file says ${count} particles but has lines for ${Math.max(0, lines.length - 3)}`);
  return lines.slice(2, 2 + count).map((line, i) => {
    const at = [20, 28, 36].map((from) => Number(line.slice(from, from + 8))) as Point3;
    if (at.some((v) => !Number.isFinite(v))) throw new Error(`particle ${i + 1} of the .gro file has no readable place: ${line}`);
    return { residue: line.slice(5, 10).trim(), atom: line.slice(10, 15).trim(), at };
  });
}

/**
 * The lines of the Martini 3 particle file that a system with these particle types needs, copied as they are: the
 * defaults, the types themselves and every pair of them. Throws when a type is not in the file.
 */
export function subsetForcefield(full: string, types: readonly string[]): { text: string; types: number; pairs: number } {
  const wanted = new Set(types);
  const [defaults, kept, pairs]: string[][] = [[], [], []];
  const found = new Set<string>();
  let section = "";
  for (let from = 0; from < full.length; ) {
    let to = full.indexOf("\n", from);
    if (to < 0) to = full.length;
    const raw = full.slice(from, to);
    from = to + 1;
    const line = raw.split(";")[0].trim();
    if (!line) continue;
    if (line.startsWith("[")) {
      section = line.replace(/[[\]\s]/g, "");
      continue;
    }
    if (section === "defaults") defaults.push(raw.trimEnd());
    else if (section === "atomtypes") {
      const type = line.slice(0, line.search(/\s/));
      if (wanted.has(type)) {
        kept.push(raw.trimEnd());
        found.add(type);
      }
    } else if (section === "nonbond_params") {
      const [a, b] = line.split(/\s+/, 2);
      if (wanted.has(a) && wanted.has(b)) pairs.push(raw.trimEnd());
    }
  }
  if (!defaults.length) throw new Error("the force field file has no [ defaults ]: it is not the Martini 3 particle file");
  const missing = [...wanted].filter((type) => !found.has(type));
  if (missing.length) throw new Error(`Martini 3.0.0 has no particle type ${missing.join(", ")}`);
  const all = (found.size * (found.size + 1)) / 2;
  const text = [
    `; Martini 3.0.0, only the ${found.size} particle types of this system and their ${pairs.length} pairs, copied line by line from`,
    `; martini_v3.0.0.itp of github.com/marrink-lab/martini-forcefields at commit ${FORCEFIELD_COMMIT.slice(0, 12)}`,
    "; (Apache License 2.0). The interactions are those of the whole file; nothing was changed.",
    ...(pairs.length < all ? [`; ${all - pairs.length} of the ${all} pairs have no line in that file either.`] : []),
    ";",
    "; Please cite: P. C. T. Souza et al., Nat. Methods 2021, 18, 382. DOI: 10.1038/s41592-021-01098-3",
    "",
    "[ defaults ]",
    ...defaults,
    "",
    "[ atomtypes ]",
    ...kept,
    "",
    "[ nonbond_params ]",
    ...pairs,
    "",
  ].join("\n");
  return { text, types: found.size, pairs: pairs.length };
}

/** The distance between two places in a cubic box that repeats in all directions. */
const across = (a: Point3, b: Point3, box: number): number => {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    let d = Math.abs(a[k] - b[k]) % box;
    if (d > box / 2) d = box - d;
    sum += d * d;
  }
  return Math.sqrt(sum);
};

export interface Solvated {
  /** edge of the cubic box */
  box: number;
  /** the molecule, moved to the middle of the box */
  solute: Point3[];
  water: Point3[];
}

/**
 * Puts a molecule in the middle of a cubic box and fills the rest with water beads on a grid. The box leaves `margin`
 * between the molecule and each wall and is never smaller than `least`; the grid is `spacing` wide, which gives 8 water
 * beads per nm3, a little under the 8.4 of Martini water at 300 K and 1 bar, so the box shrinks by a few per cent when
 * the pressure is switched on; a water bead closer than `apart` to a bead of the molecule is left out.
 */
export function solvate(solute: readonly Point3[], { margin = 1.5, least = 3.5, spacing = 0.5, apart = 0.47 } = {}): Solvated {
  if (!solute.length) throw new Error("there is no molecule to put in water");
  if (solute.some((p) => p.some((v) => !Number.isFinite(v)))) throw new Error("a bead of the molecule has no place, so the molecule cannot be put in water");
  const low = [0, 1, 2].map((k) => Math.min(...solute.map((p) => p[k])));
  const high = [0, 1, 2].map((k) => Math.max(...solute.map((p) => p[k])));
  const widest = Math.max(...[0, 1, 2].map((k) => high[k] - low[k]));
  const cells = Math.ceil(Math.max(least, widest + 2 * margin) / spacing - 1e-9);
  const box = Math.round(cells * spacing * 1000) / 1000;
  const moved = solute.map((p) => p.map((v, k) => v - (low[k] + high[k]) / 2 + box / 2) as Point3);
  const water: Point3[] = [];
  for (let i = 0; i < cells; i++)
    for (let j = 0; j < cells; j++)
      for (let k = 0; k < cells; k++) {
        const at: Point3 = [(i + 0.5) * spacing, (j + 0.5) * spacing, (k + 0.5) * spacing];
        if (moved.every((bead) => across(at, bead, box) >= apart)) water.push(at);
      }
  if (!water.length) throw new Error("no water bead fits in the box");
  return { box, solute: moved, water };
}

/**
 * Which water beads become ions: `count` of them, each as far as can be from the molecule and from the ions already
 * chosen, so that the same box always gives the same ions.
 */
export function pickIons(water: readonly Point3[], solute: readonly Point3[], box: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 0) throw new Error(`the number of ions must be a whole number, not ${count}`);
  if (count > water.length) throw new Error(`${count} ions are needed but the box holds only ${water.length} water beads: the box is too small for this charge`);
  const reach = water.map((w) => Math.min(...solute.map((bead) => across(w, bead, box))));
  const chosen: number[] = [];
  for (let n = 0; n < count; n++) {
    let best = -1;
    for (let i = 0; i < water.length; i++) if (!chosen.includes(i) && (best < 0 || reach[i] > reach[best] + 1e-9)) best = i;
    chosen.push(best);
    for (let i = 0; i < water.length; i++) reach[i] = Math.min(reach[i], across(water[i], water[best], box));
  }
  return chosen;
}

/** What the three runs share: the settings of martini_v3.0_prod.mdp of cgmartini.nl. */
const SHARED = `cutoff-scheme            = Verlet
nstlist                  = 20
rlist                    = 1.35      ; nm
verlet-buffer-tolerance  = -1
pbc                      = xyz

coulombtype              = reaction-field
rcoulomb                 = 1.1       ; nm
epsilon_r                = 15
epsilon_rf               = 0
vdw_type                 = cutoff
vdw-modifier             = Potential-shift-verlet
rvdw                     = 1.1       ; nm

constraints              = none
constraint_algorithm     = Lincs
lincs_order              = 8
lincs_warnangle          = 90
lincs_iter               = 2
`;

const COUPLED = `tcoupl                   = v-rescale
tc-grps                  = System
tau_t                    = 1.0       ; ps
ref_t                    = 300       ; K

Pcoupl                   = c-rescale
Pcoupltype               = isotropic
tau_p                    = 4.0       ; ps
ref_p                    = 1.0       ; bar
compressibility          = 3e-4      ; 1/bar

comm-mode                = Linear
nstcomm                  = 100
`;

/** The run settings of one of the three steps: em (minimise), eq (0.5 ns with 10 fs steps), md (100 ns with 20 fs steps). */
export function mdp(step: "em" | "eq" | "md"): string {
  if (step === "em")
    return `; 1. Energy minimisation: steepest descent until the largest force is under 100 kJ/mol/nm, 5000 steps at most.
integrator               = steep
nsteps                   = 5000
emtol                    = 100       ; kJ/mol/nm
emstep                   = 0.01      ; nm
nstenergy                = 100
nstlog                   = 100

${SHARED}`;
  if (step === "eq")
    return `; 2. Equilibration: 0.5 ns at 300 K and 1 bar with a time step of 10 fs, velocities drawn at 300 K.
integrator               = md
dt                       = 0.01      ; ps
nsteps                   = 50000     ; 0.5 ns
nstlog                   = 5000
nstenergy                = 5000
nstxout-compressed       = 5000      ; a frame every 50 ps

${SHARED}
${COUPLED}
gen_vel                  = yes
gen_temp                 = 300       ; K
gen_seed                 = -1
`;
  return `; 3. Production: 100 ns at 300 K and 1 bar with a time step of 20 fs. Change nsteps for a longer or shorter run.
integrator               = md
dt                       = 0.02      ; ps
nsteps                   = 5000000   ; 100 ns
nstlog                   = 25000     ; every 0.5 ns
nstenergy                = 5000      ; every 100 ps
nstxout-compressed       = 5000      ; a frame every 100 ps
compressed-x-precision   = 100

${SHARED}
${COUPLED}
gen_vel                  = no
`;
}

export const RUN_SCRIPT = `#!/usr/bin/env bash
# Minimises, equilibrates and runs the box. Call it as: bash run.sh
# Another GROMACS than "gmx":  GMX=gmx_mpi bash run.sh
set -euo pipefail
cd "$(dirname "$0")"
GMX=\${GMX:-gmx}
command -v "$GMX" >/dev/null || { echo "GROMACS was not found as '$GMX'. Load it first, or call: GMX=/path/to/gmx bash run.sh" >&2; exit 1; }

# A box of a few nm cannot be cut into domains ("There is no domain decomposition for 4 ranks"), so it runs as one
# rank with all its threads. A GROMACS built with real MPI runs as one rank when it is called without mpirun.
ONE=""
if "$GMX" --version 2>/dev/null | grep -qi "MPI library:.*thread_mpi"; then ONE="-ntmpi 1"; fi

echo "1/3 energy minimisation"
"$GMX" grompp -f em.mdp -c system.gro -p topol.top -o em.tpr
"$GMX" mdrun -deffnm em $ONE

echo "2/3 equilibration, 0.5 ns"
"$GMX" grompp -f eq.mdp -c em.gro -p topol.top -o eq.tpr
"$GMX" mdrun -deffnm eq $ONE

echo "3/3 production, 100 ns"
"$GMX" grompp -f md.mdp -c eq.gro -t eq.cpt -p topol.top -o md.tpr
"$GMX" mdrun -deffnm md $ONE

echo "Done. The trajectory is md.xtc, the last frame md.gro."
`;

const groLine = (residueNumber: number, residue: string, atom: string, number: number, at: Point3): string =>
  `${String(residueNumber % 100000).padStart(5)}${residue.padEnd(5).slice(0, 5)}${atom.padStart(5).slice(-5)}${String(number % 100000).padStart(5)}${at.map((v) => v.toFixed(3).padStart(8)).join("")}`;

export interface KitInput {
  /** the short name the files of the molecule carry, as in <stem>_cg.itp */
  stem: string;
  /** the topology of the molecule, as Barback wrote it */
  itp: string;
  /** the beads of the molecule, as Barback wrote them */
  gro: string;
  /** the whole text of martini_v3.0.0.itp */
  forcefield: string;
  /** the version of Barback, for the first lines of the files */
  version: string;
}

export interface Kit {
  /** the name of the folder in the zip file and of the zip file itself */
  folder: string;
  files: ZipEntry[];
  molecule: string;
  beads: number;
  /** edge of the cubic box, nm */
  box: number;
  water: number;
  ions: { name: "NA" | "CL"; count: number } | null;
  /** particle types and pairs copied out of the force field */
  types: number;
  pairs: number;
}

const SOLVENT: Record<"W" | "NA" | "CL", string> = {
  W: `[ moleculetype ]
; molname  nrexcl
  W        1

[ atoms ]
; nr type resnr residue atom cgnr charge
   1  W     1    W      W    1    0
`,
  NA: `[ moleculetype ]
; molname  nrexcl
  NA       1

[ atoms ]
; nr type resnr residue atom cgnr charge
   1  TQ5   1    NA     NA   1    1.0
`,
  CL: `[ moleculetype ]
; molname  nrexcl
  CL       1

[ atoms ]
; nr type resnr residue atom cgnr charge mass
   1  TQ5   1    CL     CL   1   -1.0   35.453
`,
};

/** Everything GROMACS needs to run one coarse-grained molecule in Martini 3 water. */
export function buildKit({ stem, itp, gro, forcefield, version }: KitInput): Kit {
  const facts = readTopology(itp);
  if (["W", "NA", "CL"].includes(facts.name)) throw new Error(`the molecule is called ${facts.name}, which is the name of the water or of an ion in the box: rename it in the topology first`);
  const beads = readGro(gro);
  if (beads.length !== facts.atoms) throw new Error(`the topology has ${facts.atoms} particles but the coordinates have ${beads.length}`);
  const charge = Math.round(facts.charge);
  if (Math.abs(facts.charge - charge) > 0.01) throw new Error(`the charge of ${facts.name} is ${facts.charge.toFixed(3)} e, which whole ions cannot balance`);

  const { box, solute, water } = solvate(beads.map((b) => b.at));
  const ionName: "NA" | "CL" | null = charge < 0 ? "NA" : charge > 0 ? "CL" : null;
  const ionAt = new Set(ionName ? pickIons(water, solute, box, Math.abs(charge)) : []);
  const waters = water.filter((_, i) => !ionAt.has(i));
  const ions = water.filter((_, i) => ionAt.has(i));

  const subset = subsetForcefield(forcefield, [...new Set([...facts.types, "W", ...(ionName ? ["TQ5"] : [])])]);
  const total = beads.length + water.length;
  const said = `${facts.name} in Martini 3 water`;
  const lines = [
    `${said}, written by Barback ${version}`,
    String(total).padStart(5),
    ...beads.map((b, i) => groLine(1, b.residue || facts.name, b.atom, i + 1, solute[i])),
    ...waters.map((at, i) => groLine(2 + i, "W", "W", beads.length + 1 + i, at)),
    ...ions.map((at, i) => groLine(2 + waters.length + i, ionName!, ionName!, beads.length + waters.length + 1 + i, at)),
    `${box.toFixed(5).padStart(10)}${box.toFixed(5).padStart(10)}${box.toFixed(5).padStart(10)}`,
    "",
  ];

  const top = `; ${said}. Written by Barback ${version}.
#include "martini3_subset.itp"
#include "${stem}_cg.itp"
#include "solvent.itp"

[ system ]
${said}

[ molecules ]
; name  number
${facts.name.padEnd(7)} 1
${"W".padEnd(7)} ${waters.length}
${ionName ? `${ionName.padEnd(7)} ${ions.length}\n` : ""}`;

  const solvent = `; Martini 3 water${ionName ? ` and the ion that balances the charge of ${facts.name}` : ""}, as in martini_v3.0.0_solvents_v1.itp${ionName ? " and martini_v3.0.0_ions_v1.itp" : ""}
; of github.com/marrink-lab/martini-forcefields (Apache License 2.0).

${SOLVENT.W}${ionName ? `\n${SOLVENT[ionName]}` : ""}`;

  const readme = `${said}
Written by Barback ${version} (https://github.com/strawberryHunter/barback)

RUN IT
  bash run.sh
  It calls GROMACS three times: energy minimisation, 0.5 ns of equilibration, 100 ns of production.
  GROMACS 2021 or newer is needed (the c-rescale barostat). Another name than "gmx":  GMX=gmx_mpi bash run.sh
  The box is too small to be cut into domains, so the script runs it as one rank with all its threads; with a
  GROMACS built with real MPI, call the script without mpirun.

IN THE BOX
  1 ${facts.name}, ${facts.atoms} beads${charge ? `, charge ${charge > 0 ? "+" : ""}${charge} e` : ", no charge"}
  ${waters.length} water beads (one bead stands for four water molecules: ${(4 * waters.length).toLocaleString("en-US")} waters)
${ionName ? `  ${ions.length} ${ionName === "NA" ? "sodium" : "chloride"} ${ions.length === 1 ? "ion" : "ions"} (${ionName}), only to balance the charge; no salt was added\n` : ""}  cubic box of ${box.toFixed(3)} nm; it shrinks by a few per cent in the equilibration, because the water starts on a grid

FILES
  system.gro            the box
  topol.top             what is in the box
  ${`${stem}_cg.itp`.padEnd(21)} the molecule, as Barback wrote it
  solvent.itp           water${ionName ? " and the ion" : ""}
  martini3_subset.itp   the ${subset.types} particle types of this box and their ${subset.pairs} pairs, copied line by line out of
                        martini_v3.0.0.itp (github.com/marrink-lab/martini-forcefields, commit ${FORCEFIELD_COMMIT.slice(0, 12)},
                        Apache License 2.0). Add a molecule with other types and you need the whole file.
  em.mdp eq.mdp md.mdp  the settings of the three runs
  run.sh                the three runs

SETTINGS
  Taken from martini_v3.0_prod.mdp of cgmartini.nl: time step 20 fs, reaction field with epsilon_r 15, cut-offs of
  1.1 nm, v-rescale thermostat (tau 1 ps), c-rescale barostat (tau 4 ps, compressibility 3e-4 per bar).
  Different from that file, because it is written for a membrane: one temperature group, 300 K instead of 310 K,
  the same pressure in all directions, and an equilibration with 10 fs steps before the 20 fs run.

BEFORE YOU TRUST IT
  Read the notes at the top of ${stem}_cg.itp. A model that Barback worked out has bonds and constraints from the
  structure you gave it, and no angles or dihedrals: it runs, and it is a start, not a finished model. Compare bond
  lengths and angles with an atomistic run of the molecule.

CITE
  Martini 3: P. C. T. Souza et al., Nat. Methods 2021, 18, 382. DOI: 10.1038/s41592-021-01098-3
`;

  const folder = `${stem}_martini3_run`;
  const files: ZipEntry[] = [
    { name: "README.txt", text: readme },
    { name: "run.sh", text: RUN_SCRIPT },
    { name: "system.gro", text: lines.join("\n") },
    { name: "topol.top", text: top },
    { name: `${stem}_cg.itp`, text: itp },
    { name: "solvent.itp", text: solvent },
    { name: "martini3_subset.itp", text: subset.text },
    { name: "em.mdp", text: mdp("em") },
    { name: "eq.mdp", text: mdp("eq") },
    { name: "md.mdp", text: mdp("md") },
  ].map((file) => ({ ...file, name: `${folder}/${file.name}` }));

  return { folder, files, molecule: facts.name, beads: facts.atoms, box, water: waters.length, ions: ionName ? { name: ionName, count: ions.length } : null, types: subset.types, pairs: subset.pairs };
}
