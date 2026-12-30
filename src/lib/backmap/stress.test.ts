/** Systems that could go wrong without anybody noticing: each either comes out right, or is refused in words. Lengths are nm. */
import { describe, expect, it } from "vitest";
import { drugInWater, exampleFiles } from "../../../scripts/make_back_example";
import { readGro, writeGro, type Structure } from "./gro";
import type { Given } from "./inputs";
import { finish, look, settle, type Built, type Overview } from "./job";
import { checkLines, verdict } from "./summary";

function build(files: readonly Given[], seed = 1): { overview: Overview; built: Built } {
  const { overview, ready } = look(files, "amber");
  if (!ready) throw new Error(`nothing can be placed: ${overview.troubles.map(({ file, why }) => `${file}: ${why}`).join(" | ")}`);
  return { overview, built: finish(ready, settle(ready, seed), "amber", 300) };
}

/** The blocks of one residue name after another in a structure, with their number of atoms. */
function blocks({ atoms }: Structure): [string, number][] {
  const found: [string, number][] = [];
  for (const { residue } of atoms)
    if (found.length > 0 && found[found.length - 1][0] === residue) found[found.length - 1][1]++;
    else found.push([residue, 1]);
  return found;
}

/** The lines of [ molecules ] in a topology. */
function molecules(top: string): [string, number][] {
  const lines = top.split("\n");
  return lines
    .slice(lines.indexOf("[ molecules ]") + 1)
    .filter((line) => line.trim() !== "" && !line.startsWith(";"))
    .map((line) => {
      const [name, count] = line.trim().split(/\s+/);
      return [name, Number(count)];
    });
}

const allFinite = (numbers: ArrayLike<number>) => Array.prototype.every.call(numbers, (v: number) => Number.isFinite(v));
const [melt, chain, chainMap] = exampleFiles();
const [drug, drugAtoms, drugMap] = drugInWater();

describe("systems that could go wrong quietly", () => {
  it("gives the same atoms for the same seed, other atoms for another, and passes every check each time", () => {
    const first = build([melt, chain, chainMap], 1).built;
    expect(build([melt, chain, chainMap], 1).built.files["atoms.gro"]).toBe(first.files["atoms.gro"]);
    for (const seed of [2, 3]) {
      const other = build([melt, chain, chainMap], seed).built;
      expect(other.files["atoms.gro"]).not.toBe(first.files["atoms.gro"]);
      expect(checkLines(other.report).filter(({ ok }) => !ok), `seed ${seed}`).toEqual([]);
      expect(allFinite(other.scene.atoms!.positions)).toBe(true);
    }
    console.log(`melt, seeds 1 to 3: ${first.atoms} atoms each, all checks pass`);
  }, 120_000);

  it("writes the atoms in the order and the numbers that [ molecules ] says", () => {
    for (const files of [[melt, chain, chainMap], [drug, drugAtoms, drugMap]]) {
      const { overview, built } = build(files);
      const each = new Map(overview.rows.map(({ name, atoms }) => [name, atoms]));
      const written = readGro(built.files["atoms.gro"]);
      expect(written.atoms).toHaveLength(built.atoms);
      const said = molecules(built.files["topol.top"]);
      expect(blocks(written)).toEqual(said.map(([name, count]) => [name, count * each.get(name)!]));
      expect(said.reduce((sum, [name, count]) => sum + count * each.get(name)!, 0)).toBe(built.atoms);
      console.log(`${files[0].name}: [ molecules ] ${said.map(([name, count]) => `${name} ${count}`).join(", ")} = ${built.atoms} atoms in atoms.gro`);
    }
  }, 60_000);

  it("keeps that order when water stands between the molecules in the bead structure", () => {
    const beads = readGro(drug.text);
    // the first six beads are one ibuprofen: move them behind all the rest, so water comes before and between
    const order = [...beads.atoms.keys()].slice(6).concat([0, 1, 2, 3, 4, 5]);
    const mixed: Structure = { ...beads, atoms: order.map((i) => beads.atoms[i]), positions: Float64Array.from(order.flatMap((i) => [...beads.positions.subarray(3 * i, 3 * i + 3)])) };
    const { overview, built } = build([{ name: "mixed.gro", text: writeGro(mixed) }, drugAtoms, drugMap]);
    expect(overview.left).toBe(0);
    const each = new Map(overview.rows.map(({ name, atoms }) => [name, atoms]));
    expect(blocks(readGro(built.files["atoms.gro"]))).toEqual(molecules(built.files["topol.top"]).map(([name, count]) => [name, count * each.get(name)!]));
    expect(checkLines(built.report).filter(({ ok }) => !ok)).toEqual([]);
  }, 60_000);

  it("finds the molecules by their beads, not by residue numbers that all say 1", () => {
    const beads = readGro(drug.text);
    const { overview } = look([{ name: "ones.gro", text: writeGro({ ...beads, atoms: beads.atoms.map((atom) => ({ ...atom, residueNumber: 1 })) }) }, drugAtoms, drugMap], "amber");
    expect(overview.rows.map(({ name, molecules: count }) => [name, count])).toEqual([["IBP", 12], ["SOL", 912]]);
    expect([overview.left, overview.troubles.length]).toEqual([0, 0]);
  });

  it("does as well when the box edge cuts the molecules and the whole system sits one box further", () => {
    const beads = readGro(melt.text);
    const moved: Structure = {
      ...beads,
      positions: Float64Array.from(beads.positions, (v, i) => {
        const side = beads.box[i % 3];
        return (((v % side) + side) % side) + (i % 3 === 0 ? side : 0);
      }),
    };
    const straight = build([melt, chain, chainMap]).built.report;
    const { built } = build([{ name: "moved.gro", text: writeGro(moved) }, chain, chainMap]);
    expect(checkLines(built.report).filter(({ ok }) => !ok)).toEqual([]);
    expect(built.report.beads.mean).toBeCloseTo(straight.beads.mean, 2);
    expect(built.report.hands).toEqual(straight.hands);
    console.log(`melt cut by the box and moved: beads ${built.report.beads.mean.toFixed(4)} nm (as given: ${straight.beads.mean.toFixed(4)} nm)`);
  }, 60_000);

  it("says so when a chain is put in a box smaller than itself: it runs through its own copies", () => {
    const beads = readGro(melt.text);
    const side = 1.2;
    const one: Structure = { title: "one chain", atoms: beads.atoms.slice(0, 29), positions: Float64Array.from(beads.positions.subarray(0, 87), (v) => ((v % side) + side) % side), box: [side, side, side] };
    const { overview, built } = build([{ name: "small.gro", text: writeGro(one) }, chain, chainMap]);
    expect(verdict(overview, built)).toBe("look");
    expect(checkLines(built.report).filter(({ ok }) => !ok).map(({ what }) => what)).toContain("No bond runs through a ring");
  }, 60_000);

  it("names the molecules that went wrong and where they are in atoms.gro, and counts as the system does", () => {
    // Six chains of the melt in a box of 2 nm, which is too small for them: they lie on top of each other
    const beads = readGro(melt.text);
    const side = 2;
    const tight: Structure = { title: "six chains, too tight", atoms: beads.atoms.slice(0, 6 * 29), positions: Float64Array.from(beads.positions.subarray(0, 3 * 6 * 29), (v) => ((v % side) + side) % side), box: [side, side, side] };
    const { overview, built } = build([{ name: "tight.gro", text: writeGro(tight) }, chain, chainMap]);
    const { kinds, flagged, flaggedInAll } = built.molecules;
    expect(verdict(overview, built)).toBe("look");
    expect(kinds.map(({ name, molecules }) => [name, molecules])).toEqual([["PS8", 6]]);
    const [row] = kinds;
    // One kind of molecule: its row is the report of the system
    expect([row.beads.count, row.bonds.count, row.hands, row.doubles, row.threaded.rings]).toEqual([built.report.beads.count, built.report.bonds.count, built.report.hands, built.report.doubles, built.report.threaded.rings]);
    expect(row.beads.mean).toBeCloseTo(built.report.beads.mean, 12);
    expect(row.bonds.most).toBeCloseTo(built.report.bonds.most, 12);
    expect(row.closest).toBeCloseTo(built.report.closest!.distance, 12);
    expect([flaggedInAll, row.flagged]).toEqual([flagged.length, flagged.length]);
    expect(flaggedInAll).toBeGreaterThan(0);
    expect(flagged.reduce((sum, { hands = 0 }) => sum + hands, 0)).toBe(built.report.hands.wrong);
    // Each one is where the list says: a chain has 136 atoms and is one residue of atoms.gro
    const atoms = readGro(built.files["atoms.gro"]).atoms;
    for (const { molecule, number, atom, residues, name } of flagged) {
      expect([number, atom, residues]).toEqual([molecule + 1, 1 + 136 * molecule, [molecule + 1, molecule + 1]]);
      expect([atoms[atom - 1].residue, atoms[atom - 1].residueNumber, atoms[atom + 134].residueNumber]).toEqual([name, residues[0], residues[1]]);
    }
    console.log(`six chains in 2 nm: ${flagged.map((one) => `${one.name} ${one.number}: ${Object.keys(one).filter((key) => ["hands", "doubles", "threaded", "closest", "beads", "bonds"].includes(key)).join("+")}`).join(" | ")}`);
  }, 60_000);

  it("has nothing to look at in the examples, by molecule as by system, and puts the water last", () => {
    const { overview, built } = build([drug, drugAtoms, drugMap]);
    expect(verdict(overview, built)).toBe("ok");
    expect(built.molecules.kinds.map(({ name, molecules, flagged: look }) => [name, molecules, look])).toEqual([["IBP", 12, 0], ["SOL", 912, 0]]);
    expect([built.molecules.flaggedInAll, built.molecules.flagged]).toEqual([0, []]);
    const [drugs, water] = built.molecules.kinds;
    expect(drugs.hands.count + water.hands.count).toBe(built.report.hands.count);
    expect(drugs.beads.count + water.beads.count).toBe(built.report.beads.count);
    expect(Math.min(drugs.closest!, water.closest!)).toBeCloseTo(built.report.closest!.distance, 12);
  }, 60_000);

  it("places a system in a triclinic (rhombic dodecahedron) box and preserves all nine box numbers", () => {
    // Take drugInWater() and expand its rectangular box to a larger rhombic dodecahedron so molecules stay uncrushed
    const orig = readGro(drug.text);
    const d = 5.0;
    const dodec: [number, number, number, number, number, number, number, number, number] = [d, d, d * Math.SQRT1_2, 0, 0, 0, 0, d / 2, d / 2];
    const skewedGro = writeGro({ ...orig, box: dodec });
    const { overview, built } = build([{ name: "dodec.gro", text: skewedGro }, drugAtoms, drugMap]);
    expect(overview.troubles).toHaveLength(0);
    expect(verdict(overview, built)).toBe("ok");
    expect(built.report.hands.wrong).toBe(0);
    expect(built.report.threaded.bonds).toBe(0);
    const outBox = readGro(built.files["atoms.gro"]).box;
    expect(outBox).toHaveLength(9);
    outBox.forEach((v, i) => expect(v).toBeCloseTo(dodec[i], 4));
  }, 60_000);

  it("refuses a degenerate box with zero volume, in words, and places nothing", () => {
    const lines = melt.text.trimEnd().split("\n");
    const skew = `${[...lines.slice(0, -1), "   4.31656   4.31656   0.00000   0.00000   0.00000   1.00000   0.00000   0.00000   0.00000"].join("\n")}\n`;
    const { overview, ready } = look([{ name: "skew.gro", text: skew }, chain, chainMap], "amber");
    expect(ready).toBeNull();
    expect(overview.troubles.find(({ file }) => file === "skew.gro")?.why).toMatch(/zero volume/i);
    expect(verdict(overview, null)).toBe("nothing");
  });

  it("refuses a position that is no number, a file that ends early and an empty file, each in words", () => {
    const lines = melt.text.split("\n");
    const noNumber = [...lines.slice(0, 2), `${lines[2].slice(0, 20)}     nan${lines[2].slice(28)}`, ...lines.slice(3)].join("\n");
    for (const [text, why] of [[noNumber, /no position/], [lines.slice(0, 500).join("\n"), /ends after/], ["", /number of atoms/]] as const) {
      const { overview, ready } = look([{ name: "bad.gro", text }, chain, chainMap], "amber");
      expect(ready).toBeNull();
      expect(overview.troubles.find(({ file }) => file === "bad.gro")?.why).toMatch(why);
    }
  });

  it("reads a file with the line ends of Windows as it reads any other", () => {
    const { overview } = look([{ name: melt.name, text: melt.text.replace(/\n/g, "\r\n") }, { name: chain.name, text: chain.text.replace(/\n/g, "\r\n") }, { name: chainMap.name, text: chainMap.text.replace(/\n/g, "\r\n") }], "amber");
    expect([overview.known, overview.left, overview.atoms, overview.troubles.length]).toEqual([1160, 0, 5440, 0]);
  });

  it("names the beads nobody gave a structure for and leaves them out of both files alike", () => {
    // without the structure of ibuprofen only the water is known
    const { overview, built } = build([drug]);
    expect(overview.unknown.map(({ count, beads }) => [count, beads.length])).toEqual([[12, 6]]);
    expect([overview.known, overview.left]).toEqual([228, 72]);
    expect(verdict(overview, built)).toBe("look");
    expect(blocks(readGro(built.files["atoms.gro"]))).toEqual([["SOL", 3 * 912]]);
    expect(molecules(built.files["topol.top"])).toEqual([["SOL", 912]]);
  }, 60_000);

  it("never writes a position that is no number, and counts past the 99,999 a column holds as GROMACS does", () => {
    const atom = { name: "OW", residue: "SOL", residueNumber: 1 };
    expect(() => writeGro({ title: "t", atoms: [atom, atom], positions: Float64Array.from([0, 0, 0, 1, NaN, 1]), box: [1, 1, 1] })).toThrow(/Atom 2 \(OW\) has no position: NaN\. Nothing was written\./);
    expect(() => writeGro({ title: "t", atoms: [atom], positions: Float64Array.from([0, 0, 0, 1, 1, 1]), box: [1, 1, 1] })).toThrow(/1 atoms need 3 numbers/);
    const count = 100_002;
    const text = writeGro({ title: "many", atoms: Array.from({ length: count }, (_, i) => ({ name: "OW", residue: "SOL", residueNumber: i + 1 })), positions: new Float64Array(3 * count), box: [1, 1, 1] }).split("\n");
    expect(text[1].trim()).toBe("100002");
    // atom 99,999, then 100,000 written as 0 and 100,001 as 1: the columns stay five wide
    expect([text[2 + 99_998].slice(0, 20), text[2 + 99_999].slice(0, 20), text[2 + 100_000].slice(0, 20)]).toEqual(["99999SOL     OW99999", "    0SOL     OW    0", "    1SOL     OW    1"]);
    expect(readGro(text.join("\n")).atoms).toHaveLength(count);
  });
});
