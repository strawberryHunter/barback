import { describe, expect, it } from "vitest";
import { buildKit, mdp, pickIons, readGro, readTopology, RUN_SCRIPT, solvate, subsetForcefield, type Point3 } from "./kit";

/** A force field in the layout of martini_v3.0.0.itp, with four particle types and all their pairs but one. */
const FORCEFIELD = `;;;;; a small force field
[ defaults ]
1 2 ; sigma-epsilon format of LJ parameters

[ atomtypes ]
C1  72.0 0.000 A 0.0 0.0
W   72.0 0.000 A 0.0 0.0
TQ5 36.0 0.000 A 0.0 0.0
SQ5n 54.0 0.000 A 0.0 0.0
P1  72.0 0.000 A 0.0 0.0

[ nonbond_params ]
    C1    C1  1 4.700000e-01    3.390000e+00
    C1     W  1 4.700000e-01    2.060000e+00
     W     W  1 4.700000e-01    4.650000e+00
   TQ5     W  1 3.950000e-01    3.650000e+00
   TQ5   TQ5  1 3.400000e-01    1.830000e+00
    C1   TQ5  1 3.950000e-01    1.090000e+00
  SQ5n     W  1 4.300000e-01    4.640000e+00
  SQ5n  SQ5n  1 4.100000e-01    2.800000e+00
  SQ5n   TQ5  1 3.650000e-01    2.240000e+00
    C1  SQ5n  1 4.300000e-01    1.320000e+00
    P1    P1  1 4.700000e-01    4.330000e+00
    P1     W  1 4.700000e-01    4.140000e+00
`;

const itp = (charges: number[], types = charges.map(() => "C1"), name = "MOL") => `; a comment
[ moleculetype ]
; molname nrexcl
  ${name} 1

[ atoms ]
${charges.map((q, i) => `  ${i + 1} ${types[i]} 1 ${name} B${i + 1} ${i + 1} ${q.toFixed(1)}`).join("\n")}

[ bonds ]
  1 2 1 0.47 3800
`;

const gro = (places: Point3[], name = "MOL") =>
  `test\n${String(places.length).padStart(5)}\n${places.map((p, i) => `    1${name.padEnd(5)}${`B${i + 1}`.padStart(5)}${String(i + 1).padStart(5)}${p.map((v) => v.toFixed(3).padStart(8)).join("")}`).join("\n")}\n   1.00000   1.00000   1.00000\n`;

const TWO: Point3[] = [[0, 0, 0], [0.47, 0, 0]];

describe("the run folder", () => {
  it("reads the name, the particle types and the charge of a topology", () => {
    expect(readTopology(itp([0, -1, -1.0], ["C1", "SQ5n", "SQ5n"]))).toEqual({ name: "MOL", types: ["C1", "SQ5n", "SQ5n"], charge: -2, atoms: 3 });
    expect(() => readTopology("[ moleculetype ]\n A 1\n")).toThrow(/no particles/);
    expect(() => readTopology(`${itp([0])}${itp([0])}`)).toThrow(/2 molecules where one is needed/);
    expect(() => readTopology("[ moleculetype ]\n A 1\n[ atoms ]\n 1 C1 1 A B1 1\n")).toThrow(/6 fields where 7 are needed/);
  });

  it("reads the particles of a .gro file", () => {
    const read = readGro(gro([[1.25, -0.5, 3], [0, 0, 0.001]]));
    expect(read).toEqual([{ residue: "MOL", atom: "B1", at: [1.25, -0.5, 3] }, { residue: "MOL", atom: "B2", at: [0, 0, 0.001] }]);
    expect(() => readGro("title\nmany\n")).toThrow(/number of particles/);
    expect(() => readGro("title\n    3\n    1MOL     B1    1   0.000   0.000   0.000\n")).toThrow(/says 3 particles/);
  });

  it("copies out of the force field the lines of the types it is asked for, and nothing else", () => {
    const { text, types, pairs } = subsetForcefield(FORCEFIELD, ["W", "C1", "C1"]);
    expect([types, pairs]).toEqual([2, 3]);
    const kept = text.split("\n").filter((line) => line && !line.startsWith(";"));
    expect(kept).toEqual([
      "[ defaults ]",
      "1 2 ; sigma-epsilon format of LJ parameters",
      "[ atomtypes ]",
      "C1  72.0 0.000 A 0.0 0.0",
      "W   72.0 0.000 A 0.0 0.0",
      "[ nonbond_params ]",
      "    C1    C1  1 4.700000e-01    3.390000e+00",
      "    C1     W  1 4.700000e-01    2.060000e+00",
      "     W     W  1 4.700000e-01    4.650000e+00",
    ]);
    // every line that was kept stands in the whole file as it is
    for (const line of kept.filter((l) => !l.startsWith("["))) expect(FORCEFIELD.split("\n")).toContain(line);
    // P1 and TQ5 have no pair with each other in the file: said, not invented
    expect(subsetForcefield(FORCEFIELD, ["P1", "TQ5"]).text).toMatch(/1 of the 3 pairs have no line in that file either/);
    expect(() => subsetForcefield(FORCEFIELD, ["W", "SX9"])).toThrow(/no particle type SX9/);
    expect(() => subsetForcefield("[ atomtypes ]\nW 72 0 A 0 0\n", ["W"])).toThrow(/no \[ defaults \]/);
  });

  it("fills a box with water around the molecule and leaves no water bead on it", () => {
    const { box, solute, water } = solvate([[5, 5, 5]]);
    expect(box).toBe(3.5);
    // the molecule is moved to the middle
    expect(solute).toEqual([[1.75, 1.75, 1.75]]);
    // 7 x 7 x 7 places of 0.5 nm, the one in the middle taken by the molecule
    expect(water).toHaveLength(343 - 1);
    for (const w of water) {
      expect(Math.hypot(w[0] - 1.75, w[1] - 1.75, w[2] - 1.75)).toBeGreaterThanOrEqual(0.47);
      for (const v of w) expect(v > 0 && v < box).toBe(true);
    }
    // a molecule 2 nm long: 1.5 nm of water on each side
    const long = solvate([[0, 0, 0], [2, 0, 0]]);
    expect(long.box).toBe(5);
    expect(long.solute).toEqual([[1.5, 2.5, 2.5], [3.5, 2.5, 2.5]]);
    expect(() => solvate([])).toThrow(/no molecule/);
    expect(() => solvate([[Number.NaN, 0, 0]])).toThrow(/has no place/);
  });

  it("chooses the ions far from the molecule and from each other, the same ones every time", () => {
    const { box, solute, water } = solvate(TWO);
    const chosen = pickIons(water, solute, box, 4);
    expect(new Set(chosen).size).toBe(4);
    expect(pickIons(water, solute, box, 4)).toEqual(chosen);
    const reach = (a: Point3, b: Point3) => Math.hypot(...a.map((v, k) => Math.min(Math.abs(v - b[k]), box - Math.abs(v - b[k]))));
    for (const i of chosen) {
      for (const bead of solute) expect(reach(water[i], bead)).toBeGreaterThan(1);
      for (const j of chosen) if (i !== j) expect(reach(water[i], water[j])).toBeGreaterThan(1);
    }
    expect(pickIons(water, solute, box, 0)).toEqual([]);
    expect(() => pickIons(water.slice(0, 2), solute, box, 3)).toThrow(/too small for this charge/);
    expect(() => pickIons(water, solute, box, 1.5)).toThrow(/whole number/);
  });

  it("writes the settings of the Martini 3 example file, with its units", () => {
    for (const step of ["em", "eq", "md"] as const) {
      const text = mdp(step);
      expect(text).toMatch(/coulombtype\s+= reaction-field/);
      expect(text).toMatch(/epsilon_r\s+= 15\b/);
      expect(text).toMatch(/rcoulomb\s+= 1\.1 /);
      expect(text).toMatch(/rvdw\s+= 1\.1 /);
      expect(text).toMatch(/vdw-modifier\s+= Potential-shift-verlet/);
    }
    expect(mdp("em")).toMatch(/integrator\s+= steep/);
    expect(mdp("eq")).toMatch(/dt\s+= 0\.01 /);
    expect(mdp("eq")).toMatch(/gen_vel\s+= yes/);
    expect(mdp("md")).toMatch(/dt\s+= 0\.02 /);
    expect(mdp("md")).toMatch(/nsteps\s+= 5000000 /);
    for (const step of ["eq", "md"] as const) {
      expect(mdp(step)).toMatch(/tcoupl\s+= v-rescale/);
      expect(mdp(step)).toMatch(/ref_t\s+= 300 /);
      expect(mdp(step)).toMatch(/Pcoupl\s+= c-rescale/);
      expect(mdp(step)).toMatch(/compressibility\s+= 3e-4 /);
    }
    expect(RUN_SCRIPT).toContain("set -euo pipefail");
    expect(RUN_SCRIPT.match(/grompp/g)).toHaveLength(3);
    // a small box cannot be cut into domains: every run is one rank where GROMACS has thread-MPI
    expect(RUN_SCRIPT).toContain('ONE="-ntmpi 1"');
    expect(RUN_SCRIPT.match(/mdrun -deffnm (em|eq|md) \$ONE\n/g)).toHaveLength(3);
  });

  it("puts a neutral molecule in water without ions, with files that agree with each other", () => {
    const kit = buildKit({ stem: "mol", itp: itp([0, 0]), gro: gro(TWO), forcefield: FORCEFIELD, version: "9.9.9" });
    expect(kit.ions).toBeNull();
    expect([kit.molecule, kit.beads, kit.types, kit.folder]).toEqual(["MOL", 2, 2, "mol_martini3_run"]);
    const file = (name: string) => kit.files.find((f) => f.name === `mol_martini3_run/${name}`)!.text!;
    expect(kit.files.map((f) => f.name.split("/")[1]).sort()).toEqual(["README.txt", "em.mdp", "eq.mdp", "martini3_subset.itp", "md.mdp", "mol_cg.itp", "run.sh", "solvent.itp", "system.gro", "topol.top"]);
    // the coordinate file: as many lines as its second line says, and as the topology lists
    const lines = file("system.gro").split("\n");
    expect(Number(lines[1])).toBe(2 + kit.water);
    expect(lines).toHaveLength(2 + kit.water + 4);
    expect(lines.filter((l) => l.slice(5, 10).trim() === "W")).toHaveLength(kit.water);
    expect(file("topol.top")).toMatch(new RegExp(`MOL\\s+1\\nW\\s+${kit.water}\\n$`));
    expect(lines[lines.length - 2].trim().split(/\s+/).map(Number)).toEqual([kit.box, kit.box, kit.box]);
    // no ion, so no ion type in the force field and no ion in the solvent file
    expect(file("martini3_subset.itp")).not.toContain("TQ5");
    expect(file("solvent.itp")).not.toContain("NA");
    expect(file("mol_cg.itp")).toBe(itp([0, 0]));
    expect(file("README.txt")).toContain("Barback 9.9.9");
    expect(file("README.txt")).toContain(`${kit.water} water beads`);
  });

  it("balances a charge with sodium or chloride in place of water beads", () => {
    const neutral = buildKit({ stem: "mol", itp: itp([0, 0]), gro: gro(TWO), forcefield: FORCEFIELD, version: "9.9.9" });
    const minus = buildKit({ stem: "mol", itp: itp([-1, -2], ["SQ5n", "SQ5n"]), gro: gro(TWO), forcefield: FORCEFIELD, version: "9.9.9" });
    expect(minus.ions).toEqual({ name: "NA", count: 3 });
    expect(minus.water).toBe(neutral.water - 3);
    const top = minus.files.find((f) => f.name.endsWith("topol.top"))!.text!;
    expect(top).toMatch(new RegExp(`MOL\\s+1\\nW\\s+${minus.water}\\nNA\\s+3\\n$`));
    const system = minus.files.find((f) => f.name.endsWith("system.gro"))!.text!.split("\n");
    expect(system.filter((l) => l.slice(5, 10).trim() === "NA")).toHaveLength(3);
    // the ions come last, as the topology lists them
    expect(system.slice(-5, -2).every((l) => l.slice(5, 10).trim() === "NA")).toBe(true);
    expect(minus.files.find((f) => f.name.endsWith("solvent.itp"))!.text).toMatch(/TQ5\s+1\s+NA\s+NA\s+1\s+1\.0/);
    expect(minus.files.find((f) => f.name.endsWith("martini3_subset.itp"))!.text).toContain("TQ5 36.0");

    const plus = buildKit({ stem: "mol", itp: itp([1, 0], ["SQ5n", "C1"]), gro: gro(TWO), forcefield: FORCEFIELD, version: "9.9.9" });
    expect(plus.ions).toEqual({ name: "CL", count: 1 });
    expect(plus.files.find((f) => f.name.endsWith("solvent.itp"))!.text).toMatch(/TQ5\s+1\s+CL\s+CL\s+1\s+-1\.0\s+35\.453/);
  });

  it("refuses what it cannot make a box of, and says why", () => {
    const base = { stem: "mol", forcefield: FORCEFIELD, version: "9.9.9" };
    expect(() => buildKit({ ...base, itp: itp([0.5, 0]), gro: gro(TWO) })).toThrow(/0\.500 e, which whole ions cannot balance/);
    expect(() => buildKit({ ...base, itp: itp([0, 0]), gro: gro([[0, 0, 0]]) })).toThrow(/2 particles but the coordinates have 1/);
    expect(() => buildKit({ ...base, itp: itp([0, 0], ["C1", "C1"], "W"), gro: gro(TWO, "W") })).toThrow(/called W/);
    expect(() => buildKit({ ...base, itp: itp([0, 0], ["C1", "SX9"]), gro: gro(TWO) })).toThrow(/no particle type SX9/);
  });
});
