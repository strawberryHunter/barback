/** The files to take home besides the structure: a topology to complete, and settings for a first relaxation. */
import type { Parts } from "./inputs";

/** A topology file a person gave, and what it holds. */
export interface TopologyFile {
  name: string;
  parts: Parts;
}

export interface TopologyText {
  text: string;
  /** the files of the person it includes, in their order */
  includes: string[];
  /** what is left for the person to do before GROMACS takes it, a sentence each */
  open: string[];
}

/**
 * A topology with the molecules in the order of the structure. It includes the files of the person that hold them: the
 * force field first, then files with types, then the others. What they do not hold is said in `open` and in the file.
 */
export function topologyText(title: string, lines: readonly [string, number][], given: readonly TopologyFile[] = []): TopologyText {
  const usable = given.filter(({ parts }) => !parts.isSystem);
  const needed = [...new Set(lines.map(([name]) => name))];
  const holders = new Set<TopologyFile>();
  const open: string[] = [];
  const lacking: string[] = [];
  for (const name of needed) {
    const file = usable.find(({ parts }) => parts.molecules.includes(name));
    if (file) {
      holders.add(file);
      continue;
    }
    lacking.push(name);
    const whole = given.find(({ parts }) => parts.isSystem && parts.molecules.includes(name));
    open.push(whole ? `${whole.name} holds ${name}, but it is the topology of a whole system. Put the [ moleculetype ] of ${name} into an .itp file of its own.` : `There is no [ moleculetype ] called ${name} yet.`);
  }
  const fields = usable.filter(({ parts }) => parts.hasDefaults);
  if (fields.length === 0) open.unshift("The force field is missing: the file with [ defaults ] and [ atomtypes ] comes first.");
  const rest = [...holders].filter((file) => !fields.includes(file));
  const typed = rest.filter(({ parts }) => parts.hasTypes);
  // Types have to come before every molecule, so two files that hold both cannot follow each other
  if (typed.filter(({ parts }) => parts.molecules.length > 0).length > 1 || (typed.length > 0 && fields.some(({ parts }) => parts.molecules.length > 0))) {
    open.push(`${typed.map(({ name }) => name).join(" and ")} hold types of atoms next to a molecule. GROMACS wants all types before the first molecule: move them into one file that comes first.`);
  }
  const includes = [...fields, ...typed, ...rest.filter((file) => !typed.includes(file))].map(({ name }) => name);
  const width = Math.max(...lines.map(([name]) => name.length), 4);
  return {
    includes,
    open,
    text: [
      `; Written by Barback. The molecules are in the order of atoms.gro.`,
      ...(open.length > 0 ? ["; Still to do before GROMACS takes it:", ...open.map((one) => `;   ${one}`)] : []),
      ...(fields.length === 0 ? ['; #include "your-force-field.ff/forcefield.itp"'] : []),
      ...includes.map((name) => `#include "${name}"`),
      ...lacking.map((name) => `; #include "the file with the [ moleculetype ] ${name}"`),
      "",
      "[ system ]",
      title.replace(/\s*\n\s*/g, " ") || "All atoms",
      "",
      "[ molecules ]",
      ...lines.map(([name, count]) => `${name.padEnd(width)}  ${count}`),
      "",
    ].join("\n"),
  };
}

/** The usual settings of a family of force fields, as the GROMACS manual gives them. Lengths are nm. */
export type Family = "charmm" | "amber";

const CUT_OFFS: Record<Family, string[]> = {
  charmm: ["; CHARMM36: forces switched off between 1.0 and 1.2 nm", "cutoff-scheme            = Verlet", "coulombtype              = PME", "rcoulomb                 = 1.2", "vdwtype                  = cutoff", "vdw-modifier             = force-switch", "rvdw-switch              = 1.0", "rvdw                     = 1.2", "DispCorr                 = no"],
  amber: ["; AMBER: cut-off at 1.0 nm, with the long-range correction", "cutoff-scheme            = Verlet", "coulombtype              = PME", "rcoulomb                 = 1.0", "vdwtype                  = cutoff", "rvdw                     = 1.0", "DispCorr                 = EnerPres"],
};

/** A minimization and a short run at constant volume, with a script that does both. `temperature` is K. */
export function relaxFiles(family: Family, temperature: number): Record<string, string> {
  if (!(temperature > 0 && temperature < 2000)) throw new Error(`${temperature} K is no temperature for a run.`);
  const head = (what: string) => [`; ${what}`, `; Written by Barback. Check every line against what your force field asks for.`, ""];
  return {
    "em.mdp": [
      ...head("Steepest descent: until the largest force is below 1000 kJ/mol/nm, or 5000 steps"),
      "integrator               = steep",
      "emtol                    = 1000",
      "emstep                   = 0.01",
      "nsteps                   = 5000",
      "constraints              = none",
      "",
      ...CUT_OFFS[family],
      "",
    ].join("\n"),
    "relax.mdp": [
      ...head(`20 ps at constant volume and ${temperature} K with a time step of 1 fs`),
      "integrator               = md",
      "dt                       = 0.001",
      "nsteps                   = 20000",
      "constraints              = h-bonds",
      "",
      "tcoupl                   = v-rescale",
      "tc-grps                  = System",
      "tau-t                    = 0.1",
      `ref-t                    = ${temperature}`,
      "gen-vel                  = yes",
      `gen-temp                 = ${temperature}`,
      "gen-seed                 = -1",
      "",
      "nstxout-compressed       = 1000",
      "nstenergy                = 1000",
      "nstlog                   = 1000",
      "",
      ...CUT_OFFS[family],
      "",
    ].join("\n"),
    "relax.sh": [
      "#!/bin/sh",
      `# A first relaxation of the atoms Barback has placed. Complete topol.top before you run it.`,
      "set -e",
      "gmx grompp -f em.mdp -c atoms.gro -p topol.top -o em.tpr",
      "gmx mdrun -deffnm em",
      "gmx grompp -f relax.mdp -c em.gro -p topol.top -o relax.tpr",
      "gmx mdrun -deffnm relax",
      "",
    ].join("\n"),
  };
}
