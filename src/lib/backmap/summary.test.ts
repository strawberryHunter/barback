import { describe, expect, it } from "vitest";
import type { Report } from "./check";
import type { Built, Overview } from "./job";
import { checkLines, LIMITS, overviewLines, tell } from "./summary";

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

describe("overviewLines", () => {
  it("lists the molecules that are there, the beads that are not known and the files that were not used", () => {
    expect(overviewLines(overview)).toEqual([
      "melt.gro: 1163 beads",
      "  MOL       40 x 136 atoms  ps.pdb, ps.map  (No .itp was given.)",
      "  SOL        2 x 3 atoms  built in",
      "  not known: 1 x residue XXX with the beads A B",
      "  notes.txt: It is no file that can be read here.",
      "1161 beads get atoms (5446 atoms), 2 beads are left without",
    ]);
  });

  it("asks for the structure of beads when there is none", () => {
    expect(overviewLines({ ...overview, beads: null, unknown: [], troubles: [] })[0]).toBe("No structure of beads was given: a .gro file is needed.");
  });
});

describe("tell", () => {
  const built = { report: good, atoms: 5446, left: 2, open: ["The force field is missing."], files: {}, scene: null as unknown as Built["scene"] } satisfies Built;

  it("ends with the checks and with what the topology still needs", () => {
    const text = tell(overview, built).split("\n");
    expect(text).toContain("5446 atoms placed");
    expect(text.filter((l) => l.startsWith("  ok   "))).toHaveLength(6);
    expect(text[text.length - 1]).toBe("  to do in topol.top: The force field is missing.");
  });

  it("marks what is wrong and says what to do about it", () => {
    const text = tell(overview, { ...built, report: { ...good, hands: { count: 320, wrong: 3 } } });
    expect(text).toContain("  LOOK  Handedness is kept: 3 of 320 centres with four different neighbours have the wrong hand. A mirrored centre is another molecule: do not run this structure.");
  });

  it("says so when nothing could be placed", () => {
    expect(tell({ ...overview, known: 0 }, null).split("\n").pop()).toBe("Nothing was placed: no bead of the structure is known.");
  });
});
