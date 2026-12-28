import { describe, expect, it } from "vitest";
import type { Breakdown, Flagged, Report } from "./check";
import type { Built, Overview } from "./job";
import { relaxFiles } from "./outputs";
import { checkLines, LIMITS, overviewLines, tell } from "./summary";
import { account, calledAs, EXIT, foundAt, moleculeLines, nextCommands, table, takenAs, verdict, verdictLine, wrap, wrongWith } from "./summary";

const good: Report = {
  beads: { mean: 0.0106, most: 0.0665, count: 1160 },
  bonds: { mean: 0.0014, most: 0.0526, count: 5720 },
  hands: { count: 320, wrong: 0 },
  doubles: { count: 0, wrong: 0 },
  threaded: { rings: 320, bonds: 0 },
  closest: { distance: 0.1429, atoms: [3629, 3645] },
};

const overview: Overview = {
  beads: { file: "melt.gro", count: 1163 },
  rows: [
    { name: "MOL", molecules: 40, atoms: 136, files: ["ps.pdb", "ps.map"], notes: ["No .itp was given."], isBuiltIn: false },
    { name: "SOL", molecules: 2, atoms: 3, files: [], notes: [], isBuiltIn: true },
    { name: "SOD", molecules: 0, atoms: 1, files: [], notes: [], isBuiltIn: true },
  ],
  unknown: [{ residue: "XXX", beads: ["A", "B"], count: 1 }],
  troubles: [{ file: "notes.txt", why: "It is no file that can be read here." }],
  known: 1161,
  left: 2,
  atoms: 5446,
};

describe("checkLines", () => {
  it("passes a structure that is as the melt of polystyrene comes out, with every number in nm", () => {
    const lines = checkLines(good);
    expect(lines).toHaveLength(6);
    expect(lines.every((l) => l.ok)).toBe(true);
    expect(lines[0].found).toBe("0.011 nm between a bead and the middle of its atoms (root mean square over 1160 beads, most 0.067 nm)");
    expect(lines[1].found).toBe("0.001 nm off (root mean square over 5720 bonds, most 0.053 nm)");
    expect(lines[2].found).toBe("0 of 320 centres with four different neighbours have the wrong hand");
    expect(lines[3].found).toBe("no bond that cannot turn");
    expect(lines[4].found).toBe("0 bonds through 320 rings");
    expect(lines[5].found).toBe("the two closest atoms that are more than three bonds apart are 0.143 nm from each other");
  });

  it("says to look at each thing that is wrong, and only at that", () => {
    const wrong: [Partial<Report>, number][] = [
      [{ beads: { mean: LIMITS.beadOff + 0.001, most: 0.2, count: 10 } }, 0],
      [{ bonds: { mean: LIMITS.bondOff + 0.001, most: 0.2, count: 10 } }, 1],
      [{ hands: { count: 4, wrong: 1 } }, 2],
      [{ doubles: { count: 2, wrong: 1 } }, 3],
      [{ threaded: { rings: 3, bonds: 1 } }, 4],
      [{ closest: { distance: LIMITS.closest - 0.001, atoms: [0, 9] } }, 5],
    ];
    for (const [change, which] of wrong) {
      const lines = checkLines({ ...good, ...change });
      expect(lines.map((l) => l.ok)).toEqual(lines.map((_, i) => i !== which));
      expect(lines[which].advice.length).toBeGreaterThan(20);
    }
  });

  it("passes atoms that are all far from each other", () => {
    const line = checkLines({ ...good, closest: null })[5];
    expect(line.ok).toBe(true);
    expect(line.found).toBe("no two atoms more than three bonds apart are closer than 0.400 nm");
  });
});

describe("wrap", () => {
  it("breaks at spaces, keeps every line within 80 columns and starts the next lines further in", () => {
    const lines = wrap("0.011 nm between a bead and the middle of its atoms (root mean square over 1160 beads, most 0.067 nm)", "  - ");
    expect(lines).toEqual(["  - 0.011 nm between a bead and the middle of its atoms (root mean square over", "    1160 beads, most 0.067 nm)"]);
    expect(lines.every((line) => line.length <= 80)).toBe(true);
    expect(wrap("short", "  ", "      ")).toEqual(["  short"]);
    expect(wrap("")).toEqual([]);
  });

  it("leaves a word whole that is longer than a line", () => {
    const long = "x".repeat(90);
    expect(wrap(`a ${long} b`, "  ")).toEqual(["  a", `  ${long}`, "  b"]);
  });
});

describe("table", () => {
  it("lines the columns up, numbers to the right, and leaves the last column as it is", () => {
    expect(table([["name", "count", "from"], ["MOL", "40", "ps.pdb, ps.map"], ["TIP3", "1200", "built in"]], [false, true])).toEqual([
      "  name  count  from",
      "  MOL      40  ps.pdb, ps.map",
      "  TIP3   1200  built in",
    ]);
    expect(table([])).toEqual([]);
  });
});

describe("takenAs", () => {
  it("says what a file was read as", () => {
    const atoms = [{ name: "A", residue: "X", residueNumber: 1 }];
    expect(takenAs({ is: "beads", name: "melt.gro", structure: { title: "", atoms: [...atoms, ...atoms], positions: new Float64Array(6), box: [1, 1, 1] } })).toBe("structure of beads, 2 beads");
    expect(takenAs({ is: "atoms", name: "ps.pdb", molecule: { name: "MOL", atoms: [{ ...atoms[0], element: "C" }], bonds: [], positions: new Float64Array(3) } })).toBe("structure with all atoms, 1 atom");
    expect(takenAs({ is: "map", name: "ps.map", map: { beads: [{ name: "C1", atoms: [0], shares: [1] }, { name: "R2", atoms: [0], shares: [1] }], atoms: [] } })).toBe("map from atoms to beads, 2 beads");
    expect(takenAs({ is: "ignored", name: "notes.txt", why: "It is no file that can be read here." })).toBe("not used");
    const parts = { molecules: ["POPC", "CHL1"], hasDefaults: true, hasTypes: true, isSystem: false };
    expect(takenAs({ is: "topology", name: "ff.itp", topologies: [], parts })).toBe("topology with the force field, POPC and CHL1");
    expect(takenAs({ is: "topology", name: "lipid.itp", topologies: [], parts: { ...parts, molecules: ["POPC"], hasDefaults: false } })).toBe("topology with POPC");
    expect(takenAs({ is: "topology", name: "topol.top", topologies: [], parts: { ...parts, molecules: [], hasDefaults: false, isSystem: true } })).toBe("topology of a whole system");
    expect(takenAs({ is: "topology", name: "all.itp", topologies: [], parts: { ...parts, molecules: ["A", "B", "C", "D", "E", "F", "G", "H"], hasDefaults: false } })).toBe("topology with A, B, C, D, E, F and 2 more");
  });
});

describe("overviewLines", () => {
  it("lists the molecules that are there, the beads that are not known and the files that were not used, a table each", () => {
    expect(overviewLines(overview)).toEqual([
      "melt.gro: 1163 beads, 1161 get atoms (5446 atoms), 2 left without",
      "",
      "Molecules",
      "  name  count  atoms each  from",
      "  MOL      40         136  ps.pdb, ps.map",
      "  SOL       2           3  built in",
      "  MOL: No .itp was given.",
      "",
      "Beads nobody gave a structure for: they get no atoms",
      "  residue  count  beads each  names",
      "  XXX          1           2  A B",
      "",
      "Files that gave trouble",
      "  notes.txt: It is no file that can be read here.",
    ]);
  });

  it("asks for the structure of beads when there is none, and does not count molecules then", () => {
    const lines = overviewLines({ ...overview, beads: null, rows: [{ ...overview.rows[0], molecules: 0 }], unknown: [], troubles: [], known: 0, left: 0, atoms: 0 });
    expect(lines).toEqual(["No structure of beads was given: a .gro file is needed.", "", "Molecules", "  name  count  atoms each  from", "  MOL       -         136  ps.pdb, ps.map", "  MOL: No .itp was given."]);
  });

  it("names the first eight beads of a residue that is not known", () => {
    const beads = Array.from({ length: 29 }, (_, k) => `R${k + 1}`);
    expect(overviewLines({ ...overview, unknown: [{ residue: "PS8", beads, count: 40 }] }).slice(9, 11)).toEqual(["  residue  count  beads each  names", "  PS8         40          29  R1 R2 R3 R4 R5 R6 R7 R8 ..."]);
  });

  it("keeps every line within 80 columns when a file gave a long reason", () => {
    const why = "This page reads a .gro file of beads, and for each molecule a structure with all atoms (.pdb, .gro, .mol2, .sdf), its .map file and, if you have it, its .itp file.";
    const lines = overviewLines({ ...overview, troubles: [{ file: "notes.txt", why }] });
    expect(lines.every((line) => line.length <= 80)).toBe(true);
    expect(lines.join(" ").replace(/\s+/g, " ")).toContain(`notes.txt: ${why}`);
  });
});

const everything: Overview = { ...overview, unknown: [], troubles: [], known: 1163, left: 0 };
/** The melt and its salt by molecule, with nothing to look at. */
const fine: Breakdown = {
  kinds: [
    { name: "PS8", molecules: 40, beads: { mean: 0.0106, most: 0.0665, count: 1160 }, bonds: { mean: 0.0014, most: 0.0526, count: 5720 }, hands: { count: 320, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: { rings: 320, molecules: 0 }, closest: 0.1429, flagged: 0 },
    { name: "SOD", molecules: 3, beads: { mean: 0, most: 0, count: 3 }, bonds: { mean: 0, most: 0, count: 0 }, hands: { count: 0, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: { rings: 0, molecules: 0 }, closest: null, flagged: 0 },
  ],
  flagged: [],
  flaggedInAll: 0,
};
const built = { report: good, molecules: fine, atoms: 5446, left: 0, open: ["The force field is missing."], files: relaxFiles("charmm", 300), scene: null as unknown as Built["scene"] } satisfies Built;
const mirrored = { ...built, report: { ...good, hands: { count: 320, wrong: 3 } } };

const turned: Flagged = { molecule: 6, name: "PS8", number: 7, holds: 1, atom: 817, residues: [7, 7], hands: 2, threaded: 1 };
const off: Flagged = { molecule: 41, name: "SOL", number: 13, holds: 4, atom: 5477, residues: [53, 56], closest: 0.0821, beads: 0.0712 };

describe("the checks by molecule, in words", () => {
  it("calls a molecule by its name and its number, and says where it is in atoms.gro", () => {
    expect([calledAs(turned), calledAs(off)]).toEqual(["PS8 7", "SOL 13 to 16"]);
    expect([foundAt(turned), foundAt(off)]).toEqual(["residue 7, from atom 817", "residues 53 to 56, from atom 5477"]);
  });

  it("says what is wrong with it, the gravest first", () => {
    expect(wrongWith(turned)).toBe("2 centres with the wrong hand, 1 bond through a ring");
    expect(wrongWith(off)).toBe("an atom 0.082 nm from another, its beads 0.071 nm off");
    expect(wrongWith({ ...turned, hands: undefined, threaded: undefined, doubles: 1, bonds: 0.0123 })).toBe("1 double bond turned over, its bonds 0.012 nm off");
  });

  it("makes a table with a row for each name, and a dash where there is nothing to check", () => {
    const lines = moleculeLines(fine);
    expect(lines[0]).toBe("The same checks, molecule by molecule");
    expect(lines[1].trim().split(/\s{2,}/)).toEqual(["name", "count", "beads", "bonds", "hands", "doubles", "threaded", "closest", "to look at"]);
    expect(lines[2].trim().split(/\s+/)).toEqual(["PS8", "40", "0.011", "0.001", "0/320", "-", "0", "0.143", "0"]);
    expect(lines[3].trim().split(/\s+/)).toEqual(["SOD", "3", "0.000", "-", "-", "-", "0", "-", "0"]);
    expect(lines.every((line) => line.length <= 80)).toBe(true);
    expect(lines.join("\n")).not.toContain("the worst first");
    expect(moleculeLines({ kinds: [], flagged: [], flaggedInAll: 0 })).toEqual([]);
  });

  it("lists the molecules to look at, and says how many more there are", () => {
    const lines = moleculeLines({ ...fine, flagged: [turned, off], flaggedInAll: 14 }, 2);
    expect(lines).toContain("14 molecules to look at, the worst first");
    expect(lines.slice(-5, -1)).toEqual([
      "  PS8 7 (residue 7, from atom 817): 2 centres with the wrong hand, 1 bond",
      "    through a ring",
      "  SOL 13 to 16 (residues 53 to 56, from atom 5477): an atom 0.082 nm from",
      "    another, its beads 0.071 nm off",
    ]);
    expect(lines[lines.length - 1]).toBe("  and 12 more");
    expect(lines.every((line) => line.length <= 80)).toBe(true);
    expect(moleculeLines({ ...fine, flagged: [turned], flaggedInAll: 1 }).some((line) => line.startsWith("  and "))).toBe(false);
  });

  it("is part of the account, between the checks and what the topology needs", () => {
    const parts = account(everything, built);
    expect(parts.molecules[0]).toBe("The same checks, molecule by molecule");
    const text = tell(everything, built);
    expect(text.indexOf("Checks of the")).toBeLessThan(text.indexOf("The same checks, molecule by molecule"));
    expect(text.indexOf("The same checks, molecule by molecule")).toBeLessThan(text.indexOf("topol.top still needs"));
    expect(account(everything, null).molecules).toEqual([]);
  });
});

describe("verdict", () => {
  it("is ok when every bead has atoms, no file gave trouble and every check passed", () => {
    expect(verdict(everything, built)).toBe("ok");
    expect(verdict(everything, null)).toBe("ok");
  });

  it("says to look when a check did not pass, beads are left out or a file gave trouble", () => {
    expect(verdict(everything, mirrored)).toBe("look");
    expect(verdict({ ...everything, left: 2, known: 1161 }, built)).toBe("look");
    expect(verdict({ ...everything, left: 2, known: 1161 }, null)).toBe("look");
    expect(verdict({ ...everything, troubles: overview.troubles }, built)).toBe("look");
    expect(verdict({ ...everything, troubles: overview.troubles }, null)).toBe("look");
    expect(verdict(overview, built)).toBe("look");
  });

  it("says to look when one molecule is over a limit although the numbers of the whole system pass", () => {
    const one = { ...built, molecules: { ...fine, flagged: [off], flaggedInAll: 1 } };
    expect(checkLines(one.report).every(({ ok }) => ok)).toBe(true);
    expect(verdict(everything, one)).toBe("look");
    expect(verdictLine(everything, one)).toBe("LOOK: 5446 atoms placed on 1163 beads, but 1 molecule needs a look.");
    expect(verdictLine(everything, { ...mirrored, molecules: { ...fine, flagged: [turned, off], flaggedInAll: 2 } })).toBe("LOOK: 5446 atoms placed on 1163 beads, but 1 of 6 checks did not pass and 2 molecules need a look.");
  });

  it("does not pass numbers that are no numbers", () => {
    expect(verdict(everything, { ...built, report: { ...good, bonds: { mean: NaN, most: NaN, count: 0 } } })).toBe("look");
  });

  it("is nothing when no bead is known, whatever else is right", () => {
    expect(verdict({ ...everything, known: 0, left: 1163 }, null)).toBe("nothing");
    expect(verdict({ ...everything, beads: null, known: 0 }, null)).toBe("nothing");
  });

  it("does not count what the topology still needs", () => {
    expect(verdict(everything, { ...built, open: ["The force field is missing.", "There is no [ moleculetype ] called MOL yet."] })).toBe("ok");
  });

  it("ends a command with 0, 2 or 1", () => {
    expect(EXIT).toEqual({ ok: 0, look: 2, nothing: 1 });
  });
});

describe("verdictLine", () => {
  it("says in one line what was done and why to look", () => {
    const checks = checkLines(good).length;
    expect(verdictLine(everything, built)).toBe(`OK: 5446 atoms placed on 1163 beads, all ${checks} checks passed.`);
    expect(verdictLine(everything, null)).toBe("OK: atoms can be placed on all 1163 beads (5446 atoms).");
    expect(verdictLine(overview, mirrored)).toBe(`LOOK: 5446 atoms placed on 1161 beads, but 1 of ${checks} checks did not pass, 2 beads are left without atoms and 1 file gave trouble.`);
    expect(verdictLine(overview, null)).toBe("LOOK: atoms can be placed on 1161 of 1163 beads, but 2 beads are left without atoms and 1 file gave trouble.");
    expect(verdictLine({ ...everything, left: 1, known: 1162 }, null)).toBe("LOOK: atoms can be placed on 1162 of 1163 beads, but 1 bead is left without atoms.");
    expect(verdictLine({ ...overview, known: 0 }, null)).toBe("NOTHING: no atoms can be placed, no bead of melt.gro is known.");
    expect(verdictLine({ ...overview, beads: null, known: 0 }, null)).toBe("NOTHING: no atoms can be placed, no structure of beads was given.");
  });
});

describe("nextCommands", () => {
  it("gives the commands of relax.sh word for word, and nothing when the file is not there", () => {
    const files = relaxFiles("amber", 310);
    const commands = nextCommands(files);
    expect(commands).toEqual(["gmx grompp -f em.mdp -c atoms.gro -p topol.top -o em.tpr", "gmx mdrun -deffnm em", "gmx grompp -f relax.mdp -c em.gro -p topol.top -o relax.tpr", "gmx mdrun -deffnm relax"]);
    for (const command of commands) expect(files["relax.sh"].split("\n")).toContain(command);
    expect(nextCommands({})).toEqual([]);
  });
});

describe("account", () => {
  it("gives the parts that tell puts under each other, with an empty line between them", () => {
    const parts = account(everything, built);
    expect(parts.found).toEqual(overviewLines(everything));
    expect(parts.checks[0]).toBe("Checks of the 5446 atoms that were placed");
    expect(parts.needs).toEqual(["topol.top still needs", "  - The force field is missing."]);
    expect(parts.next[0]).toBe("Next, in the folder of the files, once topol.top is complete");
    expect(parts.verdict).toBe(verdictLine(everything, built));
    expect(parts.molecules).toEqual(moleculeLines(fine));
    expect(tell(everything, built)).toBe([parts.found, parts.checks, parts.molecules, parts.needs, parts.next, [parts.verdict]].map((part) => part.join("\n")).join("\n\n"));
  });

  it("has only what was found and the verdict before anything is placed", () => {
    expect(account(everything, null)).toEqual({ found: overviewLines(everything), checks: [], molecules: [], needs: [], next: [], verdict: "OK: atoms can be placed on all 1163 beads (5446 atoms)." });
  });
});

describe("tell", () => {
  it("gives the checks as rows, what the topology still needs, the commands of relax.sh and the verdict last", () => {
    const text = tell(everything, built).split("\n");
    const checks = checkLines(good);
    expect(text.filter((l) => l.startsWith("  ok    "))).toEqual(checks.map(({ what }) => `  ok    ${what}`));
    expect(text).toContain("Checks of the 5446 atoms that were placed");
    expect(text.slice(text.indexOf("topol.top still needs"), text.indexOf("topol.top still needs") + 2)).toEqual(["topol.top still needs", "  - The force field is missing."]);
    const next = text.indexOf("Next, in the folder of the files, once topol.top is complete");
    expect(text.slice(next + 1, next + 6)).toEqual([...nextCommands(built.files).map((command) => `  ${command}`), "  (sh relax.sh runs these 4 lines)"]);
    expect(text.slice(-2)).toEqual(["", `OK: 5446 atoms placed on 1163 beads, all ${checks.length} checks passed.`]);
    expect(text.every((line) => line.length <= 80)).toBe(true);
  });

  it("marks what is wrong, says what to do about it and puts it before the commands", () => {
    const text = tell(everything, { ...mirrored, open: [] });
    expect(text).toContain("  LOOK  Handedness is kept\n        3 of 320 centres with four different neighbours have the wrong hand\n        > A mirrored centre is another molecule: do not run this structure.");
    expect(text).toContain("\n\nNext, in the folder of the files, once what is marked LOOK is dealt with\n  gmx grompp");
    expect(text.split("\n").filter((l) => l.startsWith("        > "))).toHaveLength(1);
    expect(text.split("\n").pop()).toMatch(/^LOOK: 5446 atoms placed on 1163 beads, but 1 of \d+ checks did not pass\.$/);
  });

  it("gives the account of the files alone when nothing is placed yet", () => {
    const text = tell(everything, null);
    expect(text).not.toContain("Checks of");
    expect(text.split("\n").pop()).toBe("OK: atoms can be placed on all 1163 beads (5446 atoms).");
  });

  it("says so when nothing could be placed", () => {
    expect(tell({ ...overview, known: 0 }, null).split("\n").pop()).toBe("NOTHING: no atoms can be placed, no bead of melt.gro is known.");
  });
});
