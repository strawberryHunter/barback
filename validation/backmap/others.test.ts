import { describe, expect, it } from "vitest";
import { place } from "../../src/lib/backmap/place";
import { beadsAt, load } from "./molecules";
import { atomName, backwardMap, beadGro, beadName, BOX, codeOf, MIDDLE, readGro, tally } from "./others";
import { compare } from "./truth";

describe("codeOf", () => {
  it("makes a residue name of four letters that differs for molecules with the same start", () => {
    expect(codeOf("ibuprofen", 1)).toBe("IBU2");
    expect(codeOf("polystyrene8", 6)).not.toBe(codeOf("polypropylene24", 5));
    expect(() => codeOf("tenth", 9)).toThrow(/one digit/);
  });
});

describe("backwardMap", () => {
  const kind = load("ibuprofen");
  const text = backwardMap(kind, "IBU2", "amber");

  it("names the molecule, its beads and the target as Backward reads them", () => {
    expect(text).toContain("[ molecule ]\nIBU2\n");
    expect(text).toContain(`[ martini ]\n${kind.beads.map((_, b) => beadName(b)).join(" ")}\n`);
    expect(text).toContain("[ mapping ]\namber\n");
    expect(text).not.toMatch(/chiral|trans|cis/);
  });

  const rows = text.slice(text.indexOf("[ atoms ]")).split("\n").slice(1).filter(Boolean).map((row) => row.trim().split(/\s+/));
  const homes = (i: number) => kind.beads.flatMap((bead, b) => (bead.atoms.includes(i) ? [beadName(b)] : []));

  it("lists every atom once, in its order, with its own bead never weighing less than the others together", () => {
    expect(rows).toHaveLength(kind.molecule.atoms.length);
    rows.forEach(([number, name, ...beads], i) => {
      expect(Number(number)).toBe(i + 1);
      expect(name).toBe(atomName(kind.molecule.atoms[i].element, i));
      const own = beads.filter((bead) => homes(i).includes(bead)).length;
      expect(own).toBeGreaterThanOrEqual(beads.length - own);
      expect(own).toBeGreaterThan(0);
    });
  });

  it("leans an atom bonded into another bead one third towards it, and gives a hydrogen the line of its heavy atom", () => {
    const isHeavy = (i: number) => kind.molecule.atoms[i].element !== "H";
    const across = kind.molecule.bonds.find(([i, j]) => isHeavy(i) && isHeavy(j) && homes(i).length === 1 && homes(j).length === 1 && homes(i)[0] !== homes(j)[0]);
    if (!across) throw new Error("ibuprofen has bonds between beads, and none was found");
    const [i, j] = across;
    expect(rows[i].slice(2).filter((bead) => bead === homes(i)[0])).toHaveLength(2);
    expect(rows[i].slice(2)).toContain(homes(j)[0]);
    const hydrogen = kind.molecule.bonds.find(([a, b]) => isHeavy(a) !== isHeavy(b));
    if (!hydrogen) throw new Error("ibuprofen has hydrogens, and no bond to one was found");
    const [h, seat] = isHeavy(hydrogen[0]) ? [hydrogen[1], hydrogen[0]] : hydrogen;
    expect(rows[h].slice(2)).toEqual(rows[seat].slice(2));
  });

  it("refuses a molecule with an atom that no bead holds", () => {
    const short = { molecule: kind.molecule, beads: kind.beads.slice(1) };
    expect(() => backwardMap(short, "IBU2", "amber")).toThrow(/is in no bead/);
  });
});

describe("beadGro and readGro", () => {
  const kind = load("ibuprofen");
  const text = beadGro(kind, "IBU2", kind.answers[0]);

  it("writes the beads where the atoms of the answer put them, in the middle of the box", () => {
    const { names, positions } = readGro(text);
    expect(names).toEqual(kind.beads.map((_, b) => beadName(b)));
    const at = beadsAt(kind, kind.answers[0], MIDDLE);
    positions.forEach((value, i) => expect(value).toBeCloseTo(at[i], 3));
    expect(text.trimEnd().split("\n").pop()?.trim().split(/\s+/).map(Number)).toEqual(BOX);
  });

  it("fails on a file that is cut short or says no number of atoms", () => {
    expect(() => readGro(text.split("\n").slice(0, 5).join("\n"))).toThrow(/announces 6 atoms and holds 2 lines/);
    expect(() => readGro("title\nmany\n")).toThrow(/second line/);
  });
});

describe("tally", () => {
  const kind = load("ibuprofen");

  it("finds nothing wrong with the answers themselves", () => {
    const moved = kind.answers.map((answer) => answer.map((v) => v + MIDDLE));
    const row = tally("ibuprofen", kind, kind.answers, moved);
    expect(row.off.most).toBeCloseTo(0, 9);
    expect(row.hands).toEqual({ count: kind.answers.length * kind.stereocentres, wrong: 0 });
    expect(row.doubles.wrong).toBe(0);
    expect(row.threaded).toBe(0);
    expect(row.shapes).toBe(kind.answers.length);
  });

  it("counts every hand as wrong when the mirror image comes back", () => {
    const mirrored = kind.answers.map((answer) => answer.map((v, i) => (i % 3 === 0 ? MIDDLE - v : MIDDLE + v)));
    const row = tally("ibuprofen", kind, kind.answers, mirrored);
    expect(row.hands.count).toBeGreaterThan(0);
    expect(row.hands.wrong).toBe(row.hands.count);
  });

  it("gives Barback's own atoms the numbers of truth.ts", () => {
    const placed = kind.answers.map((answer, k) => place([{ kind, beads: beadsAt(kind, answer, MIDDLE) }], BOX, { seed: k + 1 }).positions);
    const { time: _time, ...known } = compare("ibuprofen");
    expect(tally("ibuprofen", kind, kind.answers, placed)).toEqual(known);
  });

  it("refuses atoms of another molecule and a number of shapes that does not fit", () => {
    expect(() => tally("ibuprofen", kind, kind.answers.slice(0, 1), [new Float64Array(9)])).toThrow(/3 atoms came back for a molecule of 33/);
    expect(() => tally("ibuprofen", kind, kind.answers, [])).toThrow(/10 answers and 0 sets/);
  });
});
