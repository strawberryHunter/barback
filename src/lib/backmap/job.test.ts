import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beadsAt, load } from "../../../validation/backmap/molecules";
import { readGro, writeGro } from "./gro";
import { itpOf, pdbOf } from "./testing";
import { finish, look, numberOf, OTHER, settle, tellingElement } from "./job";
import { reseedMolecules } from "./place";

const known = load("ibuprofen");
const MAP = readFileSync(new URL("../../../validation/backmap/molecules/ibuprofen.map", import.meta.url), "utf8");
const PDB = { name: "ibuprofen.pdb", text: pdbOf(known.molecule) };

/** Two ibuprofen, a bead of water, a sodium ion and two beads that nothing is known about; nm */
const beads = [...beadsAt(known, known.molecule.positions, 1), ...beadsAt(known, known.answers[0], 3), 4.5, 4.5, 4.5, 0.5, 4.5, 4.5, 4.5, 0.5, 0.5, 4.8, 0.5, 0.5];
const names = known.beads.map(({ name }) => name);
const atoms = [
  ...names.map((name) => ({ name, residue: "IBU", residueNumber: 1 })),
  ...names.map((name) => ({ name, residue: "IBU", residueNumber: 2 })),
  { name: "W", residue: "W", residueNumber: 3 },
  { name: "NA", residue: "ION", residueNumber: 4 },
  { name: "A", residue: "XXX", residueNumber: 5 },
  { name: "B", residue: "XXX", residueNumber: 5 },
];
const GRO = { name: "system.gro", text: writeGro({ title: "two ibuprofen in water", atoms, positions: Float64Array.from(beads), box: [5, 5, 5] }) };
const FILES = [GRO, PDB, { name: "ibuprofen.map", text: MAP }];

describe("tellingElement", () => {
  it("is the rarest heavy atom of a bead", () => {
    expect(tellingElement([6, 6, 8, 15, 8])).toBe(15);
    expect(tellingElement([6, 8, 7])).toBe(7);
    expect(tellingElement([6, 6])).toBe(6);
    expect(tellingElement([numberOf("Na")])).toBe(11);
    expect(numberOf("Xe")).toBe(OTHER);
  });
});

describe("look", () => {
  it("lists the molecules that are ready while the beads are missing", () => {
    const { overview, scene, ready } = look(FILES.slice(1), "charmm");
    expect(overview.beads).toBeNull();
    expect(overview.rows).toEqual([{ name: "MOL", molecules: 0, atoms: 33, files: ["ibuprofen.pdb", "ibuprofen.map"], notes: ["Without a topology the atoms keep the order and the names of ibuprofen.pdb."], isBuiltIn: false }]);
    expect(scene).toBeNull();
    expect(ready).toBeNull();
  });

  it("finds the molecules, water and ions, and says what is left", () => {
    const { overview, scene, ready } = look(FILES, "charmm");
    expect(overview.beads).toEqual({ file: "system.gro", count: 16 });
    expect(overview.rows.map(({ name, molecules, atoms: count, isBuiltIn }) => [name, molecules, count, isBuiltIn])).toEqual([["MOL", 2, 33, false], ["SOL", 4, 3, true], ["SOD", 1, 1, true]]);
    expect(overview.unknown).toEqual([{ residue: "XXX", beads: ["A", "B"], count: 1 }]);
    expect([overview.known, overview.left, overview.atoms]).toEqual([14, 2, 79]);
    expect(overview.troubles).toEqual([]);
    expect(ready).not.toBeNull();
    expect([...scene!.beads.molecule]).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 3, -1, -1]);
    expect([...scene!.beads.water]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
    // The last bead of ibuprofen holds its acid, a bead of water four oxygens, the ion one sodium
    expect([scene!.beads.element[5], scene!.beads.heavy[12], scene!.beads.element[13], scene!.beads.heavy[14]]).toEqual([8, 4, 11, 0]);
    expect(scene!.beads.bonds.length).toBeGreaterThanOrEqual(2 * 2 * 5);
    expect(scene!.atoms).toBeNull();
  });

  it("calls water and ions as the force field does", () => {
    expect(look(FILES, "amber").overview.rows.map(({ name }) => name)).toEqual(["MOL", "SOL", "NA"]);
    expect(look(FILES, "charmm-gui").overview.rows.map(({ name }) => name)).toEqual(["MOL", "TIP3", "SOD"]);
  });

  it("says what is wrong with a file", () => {
    const oleate = load("oleate").molecule;
    const more = [
      ...FILES,
      { name: "old.gro", text: GRO.text },
      { name: "oleate.pdb", text: pdbOf(oleate) },
      { name: "oleate.map", text: readFileSync(new URL("../../../validation/backmap/molecules/oleate.map", import.meta.url), "utf8") },
      { name: "cholesterol.map", text: readFileSync(new URL("../../../validation/backmap/molecules/cholesterol.map", import.meta.url), "utf8") },
      { name: "sucrose.itp", text: itpOf(load("sucrose").molecule, "SUC") },
      { name: "notes.txt", text: "hello" },
    ];
    const troubles = new Map(look(more, "charmm").overview.troubles.map(({ file, why }) => [file, why]));
    expect([...troubles.keys()].sort()).toEqual(["cholesterol.map", "notes.txt", "oleate.pdb", "sucrose.itp", "system.gro"]);
    expect(troubles.get("system.gro")).toBe("old.gro came after it and is the bead structure now.");
    expect(troubles.get("cholesterol.map")).toBe("No structure with all atoms was given that this map fits.");
    expect(troubles.get("sucrose.itp")).toBe("It holds SUC, but a topology has no positions. Bring a structure of SUC with all its atoms as well (.pdb, .gro, .mol2 or .sdf).");
    expect(troubles.get("oleate.pdb")).toMatch(/^No molecule in old\.gro has its beads: /);
  });
});

describe("settle and finish", () => {
  const { ready } = look([...FILES, { name: "ibu.itp", text: itpOf(known.molecule, "IBU") }], "charmm");
  const heard: number[] = [];
  const settled = settle(ready!, 1, (done) => heard.push(done));
  const built = finish(ready!, settled, "charmm", 310);

  it("places the atoms of what is known and tells how far it is", () => {
    expect(settled.placed.positions.length).toBe(3 * 79);
    expect(heard[heard.length - 1]).toBe(1);
    expect(heard.every((done, i) => i === 0 || done >= heard[i - 1])).toBe(true);
    expect(built.report.beads.most).toBeLessThan(0.02);
    expect(built.report.hands).toEqual({ count: 2, wrong: 0 });
    expect([built.atoms, built.left]).toEqual([79, 2]);
  });

  it("writes the structure, a topology with the files given, and the first run", () => {
    expect(Object.keys(built.files)).toEqual(["atoms.gro", "topol.top", "em.mdp", "relax.mdp", "relax.sh", "ibu.itp"]);
    const structure = readGro(built.files["atoms.gro"]);
    expect(structure.title).toBe("two ibuprofen in water: all atoms, placed by Barback");
    expect(structure.atoms.length).toBe(79);
    expect(structure.atoms.slice(66).map(({ name, residue }) => `${residue} ${name}`)).toEqual(["SOD SOD", ...new Array(4).fill(["SOL OW", "SOL HW1", "SOL HW2"]).flat()]);
    expect(built.files["topol.top"]).toContain('\n#include "ibu.itp"\n');
    expect(built.files["topol.top"]).toMatch(/\[ molecules \]\nIBU +2\nSOD +1\nSOL +4\n$/);
    expect(built.files["relax.mdp"]).toMatch(/^ref-t += 310$/m);
    expect(built.open).toEqual(["The force field is missing: the file with [ defaults ] and [ atomtypes ] comes first.", "There is no [ moleculetype ] called SOD yet.", "There is no [ moleculetype ] called SOL yet."]);
  });

  it("draws every atom with the bead it comes out of", () => {
    const { beads: drawnBeads, atoms: drawnAtoms } = built.scene;
    expect(drawnAtoms!.element.length).toBe(79);
    expect(drawnAtoms!.bonds.length).toBe(2 * (2 * known.molecule.bonds.length + 8));
    // Atoms of the second ibuprofen come out of its six beads, those of water out of the one bead
    expect(new Set(drawnAtoms!.bead.subarray(33, 66))).toEqual(new Set([6, 7, 8, 9, 10, 11]));
    expect(new Set(drawnAtoms!.bead.subarray(66, 78))).toEqual(new Set([12]));
    // No atom is far from its bead, nm
    for (let a = 0; a < 79; a++) {
      const b = drawnAtoms!.bead[a];
      expect(Math.hypot(...[0, 1, 2].map((axis) => drawnAtoms!.positions[3 * a + axis] - drawnBeads.positions[3 * b + axis]))).toBeLessThan(0.45);
    }
  });

  it("reseeds selected molecules with finite positions and keeps ring threading at 0", () => {
    const reseeded = reseedMolecules(ready!.found.copies, settled.placed, ready!.structure.box, [0], 42);
    expect(reseeded.first).toEqual(settled.placed.first);
    expect(reseeded.positions.length).toBe(settled.placed.positions.length);
    for (let i = 0; i < reseeded.positions.length; i++) {
      expect(Number.isFinite(reseeded.positions[i])).toBe(true);
    }
    expect(settled.report.threaded.bonds).toBe(0);
  });
});
