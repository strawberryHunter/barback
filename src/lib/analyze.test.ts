import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze, analyzePublished, nameOf, shownNames } from "./analyze";
import { createEngine } from "./automap";
import { keyOf, library } from "./library";
import { beadTypes } from "./typing";

const engine = createEngine(library());
const naphthalene = readFileSync("public/example/ENAPH.pdb", "utf8");
const open = (options = {}) => analyze(naphthalene, "ENAPH.pdb", { engine, points: 200, ...options }).molecules[0];
const cut = (beads: { atoms: number[] }[]) => beads.map((b) => [...b.atoms].sort((x, y) => x - y).join(",")).sort().join(" | ");

describe("analyze", () => {
  it("lists no other mappings unless it is asked to", () => {
    const m = open();
    expect(m.mappings).toEqual([]);
    expect(m.origin).toBe("published");
  });

  it("puts the mapping it proposes first, the published one when there is one", () => {
    const published = open({ alternatives: 5 });
    expect(published.mappings.length).toBeGreaterThan(2);
    expect(published.mappings[0].published).toBe(true);
    expect(cut(published.mappings[0].beads)).toBe(cut(published.beads));
    expect(new Set(published.mappings.map((o) => cut(o.beads))).size).toBe(published.mappings.length);
    const predicted = open({ alternatives: 5, predict: true });
    expect(predicted.origin).toBe("predicted");
    expect(predicted.mappings.every((o) => !o.published)).toBe(true);
    expect(cut(predicted.mappings[0].beads)).toBe(cut(predicted.beads));
    const chances = predicted.mappings.map((o) => o.probability!);
    expect(chances).toEqual([...chances].sort((a, b) => b - a));
  });

  it("uses the mapping a person chose, in the beads and in the files", () => {
    const m = open({ alternatives: 5, choices: { 0: { mapping: 2, types: {} } } });
    expect(m.mapping).toBe(2);
    expect(m.origin).toBe("predicted");
    expect(cut(m.beads)).toBe(cut(m.mappings[2].beads));
    expect(m.files!.ndx.match(/^\[ /gm)).toHaveLength(m.beads.filter((b) => b.atoms.length).length);
    expect(() => open({ alternatives: 5, choices: { 0: { mapping: 40, types: {} } } })).toThrow(/there is no mapping 40/);
  });

  it("uses a bead type set by hand and remembers what it proposed", () => {
    const before = open();
    const m = open({ choices: { 0: { mapping: 0, types: { 1: "SN4a" } } } });
    expect(m.beads[1].type).toBe("SN4a");
    expect(m.proposed).toEqual({ 1: before.beads[1].type });
    expect(m.files!.itp).toMatch(/^\s+2\s+SN4a\s/m);
    expect(before.files!.itp).not.toContain("SN4a");
    // naming the type it already has is no change
    expect(open({ choices: { 0: { mapping: 0, types: { 1: before.beads[1].type } } } }).proposed).toEqual({});
  });

  it("refuses types and beads that do not exist, and warns of a charge that does not fit", () => {
    expect(() => open({ choices: { 0: { mapping: 0, types: { 0: "Z9" } } } })).toThrow(/"Z9" is not a Martini 3 bead type/);
    expect(() => open({ choices: { 0: { mapping: 0, types: { 0: "W" } } } })).toThrow(/not a Martini 3 bead type/);
    expect(() => open({ choices: { 0: { mapping: 0, types: { 77: "C1" } } } })).toThrow(/there is no bead 78/);
    expect(open({ choices: { 0: { mapping: 0, types: { 0: "SQ5n" } } } }).notes.join(" ")).toMatch(/typed SQ5n, a type for charged beads, but its atoms carry no charge/);
  });

  it("gives for every bead the types that fit, with both answers and published beads that can be drawn", () => {
    const real = new Set(["R", "S", "T"].flatMap(beadTypes));
    const byKey = new Map(library().map((m) => [keyOf(m), m]));
    for (const { votes } of open({ predict: true }).detail) {
      expect(votes.length).toBeGreaterThan(0);
      for (const vote of votes) {
        expect(real.has(vote.type)).toBe(true);
        expect(vote.part).toBeCloseTo((vote.bySimilar + vote.byNetwork!) / 2, 9);
        const seen = vote.evidence.map((e) => `${e.key} ${e.atoms.join(",")}`);
        expect(new Set(seen).size).toBe(seen.length);
        for (const e of vote.evidence) {
          const source = byKey.get(e.key)!;
          const bead = source.beads.find((b) => b.atoms.join() === e.atoms.join());
          expect(bead?.type, `${e.key} ${e.atoms}`).toBe(vote.type);
        }
      }
    }
  });

  it("says which beads are virtual sites, as the topology it writes has them", () => {
    const m = open();
    const section = (name: string) => (m.files!.itp.split(`[ ${name} ]`)[1] ?? "").split("[")[0].split("\n").filter((l) => /^\s*\d/.test(l));
    const written = [...section("virtual_sites3"), ...section("virtual_sitesn")].map((l) => Number(l.trim().split(/\s+/)[0]) - 1);
    expect(m.sites.map((s) => s.bead).sort()).toEqual(written.sort());
    for (const s of m.sites) expect(s.from.every((k) => !m.sites.some((other) => other.bead === k))).toBe(true);
  });
});

describe("nameOf", () => {
  const unknown = { match: null };

  it("takes the title of the file over a residue code, and the name of the file over a number", () => {
    // PubChem writes the number of the compound where the name goes: aspirin.sdf starts with "2244"
    expect(nameOf({ name: "2244" }, unknown, "aspirin", "2244")).toBe("aspirin");
    expect(nameOf({ name: "" }, unknown, "aspirin", " 156391 ")).toBe("aspirin");
    expect(nameOf({ name: "IBP" }, unknown, "file", "ibuprofen")).toBe("ibuprofen");
    expect(nameOf({ name: "IBP" }, unknown, "file", "")).toBe("IBP");
    expect(nameOf({ name: "1-ethylnaphthalene" }, unknown, "file", "2244")).toBe("1-ethylnaphthalene");
    // Open Babel calls a molecule it does not know UNL in a PDB file and UNL1 in a MOL2 file
    expect(nameOf({ name: "UNL" }, unknown, "aspirin", "2244")).toBe("aspirin");
    expect(nameOf({ name: "UNL1" }, unknown, "naproxen", "156391")).toBe("naproxen");
    expect(nameOf({ name: "UNL" }, unknown, "file", "aspirin")).toBe("aspirin");
  });
});

describe("shownNames", () => {
  it("numbers the atoms of a file that calls them all by their element, and leaves real names alone", () => {
    const bare = ["O", "O", "C", "H", "N"].map((el) => ({ name: el, el }));
    expect(shownNames(bare, [0, 1, 2, 4])).toEqual(["O1", "O2", "C", "N"]);
    const named = [{ name: "C1", el: "C" }, { name: "CA", el: "C" }, { name: "CA", el: "C" }, { name: "CL", el: "Cl" }, { name: "CL", el: "Cl" }];
    expect(shownNames(named, [0, 1, 2, 3, 4])).toEqual(["C1", "CA", "CA", "CL4", "CL5"]);
    expect(shownNames(named, [])).toEqual([]);
  });
});

describe("analyzePublished", () => {
  it("opens a published model by its key, with the beads and virtual sites of its topology", () => {
    const source = library().find((m) => m.beads.filter((b) => b.site).length === 2 && m.beads.every((b) => b.atoms.length))!;
    const { file, molecules } = analyzePublished(keyOf(source), { engine });
    expect(file.format).toBe("library");
    const [m] = molecules;
    expect(m.origin).toBe("published");
    expect(m.match?.id).toBe(source.id);
    expect(m.beads.map((b) => b.type)).toEqual(source.beads.map((b) => b.type));
    expect(m.sites.map((s) => s.bead)).toEqual(source.beads.flatMap((b, k) => (b.site ? [k] : [])));
    // there are no positions, so nothing that needs them is made up
    expect([m.files, m.sasaAA, m.rgAA]).toEqual([null, null, null]);
  });

  it("knows the beads a ring centre is built from", () => {
    const source = library().find((m) => m.beads.some((b) => !b.atoms.length))!;
    const [m] = analyzePublished(keyOf(source), { engine }).molecules;
    const centre = m.sites.find((s) => s.kind === "centre")!;
    expect(m.beads[centre.bead].atoms).toEqual([]);
    expect(centre.from.length).toBeGreaterThanOrEqual(3);
  });

  it("says so when there is no such model", () => {
    expect(() => analyzePublished("sm:NOPE", { engine })).toThrow(/no published model "sm:NOPE"/);
  });
});

describe("analyze with an atomistic trajectory", () => {
  const ibuprofen = readFileSync("public/example/ibuprofen.pdb", "utf8");
  const atoms = ibuprofen.split("\n").filter((l) => /^(ATOM|HETATM)/.test(l));
  /** the same structure three times, each time moved by `shift` along x and wrapped into a box of `box` Angstrom when one is given */
  const trajectory = (box?: number) => {
    const frame = (n: number) => {
      const lines = atoms.map((l) => {
        let x = Number(l.slice(30, 38)) + 3 * n;
        if (box) x -= box * Math.floor(x / box);
        return `${l.slice(0, 30)}${x.toFixed(3).padStart(8)}${l.slice(38)}`;
      });
      return [`MODEL ${n + 1}`, ...lines, "ENDMDL"].join("\n");
    };
    return [...(box ? [`CRYST1${box.toFixed(3).padStart(9)}${(40).toFixed(3).padStart(9)}${(40).toFixed(3).padStart(9)}  90.00  90.00  90.00 P 1           1`] : []), frame(0), frame(1), frame(2)].join("\n");
  };
  const open = (text: string, temperature?: number) => analyze(ibuprofen, "ibuprofen.pdb", { engine, points: 200, trajectory: { text, filename: "md.pdb", temperature } }).molecules[0];

  it("finds the lengths the topology holds and the angles of the structure when every frame is that structure", () => {
    const m = open(trajectory());
    const bonded = m.bonded!;
    expect(bonded.frames).toBe(3);
    expect(bonded.temperature).toBe(300);
    const kinds = bonded.terms.map((t) => t.kind);
    console.log(`ibuprofen: ${m.beads.length} beads, ${kinds.filter((k) => k === "bond").length} bonds, ${kinds.filter((k) => k === "constraint").length} constraints, ${kinds.filter((k) => k === "angle").length} angles over ${bonded.frames} frames`);
    expect(kinds.filter((k) => k === "angle").length).toBeGreaterThan(0);
    for (const t of bonded.terms) {
      // a length is written with three decimals, so the model is within 0.0005 nm of the frames
      expect(Math.abs(t.mean - t.model)).toBeLessThan(t.kind === "angle" ? 1e-6 : 0.00051);
      expect(t.sd).toBeLessThan(1e-9);
    }
    expect(bonded.itp).toContain("[ angles ]");
    expect(bonded.notes[0]).toMatch(/3 frames are few/);
    expect(m.files!.itp).not.toContain("[ angles ]");
  });

  it("puts a molecule together that the box cut in two", () => {
    const whole = open(trajectory()).bonded!;
    const cutUp = open(trajectory(7)).bonded!;
    expect(cutUp.terms.map((t) => t.mean.toFixed(6))).toEqual(whole.terms.map((t) => t.mean.toFixed(6)));
  });

  it("takes the temperature it is given and gives nothing without a trajectory", () => {
    expect(open(trajectory(), 310).bonded!.temperature).toBe(310);
    expect(analyze(ibuprofen, "ibuprofen.pdb", { engine, points: 200 }).molecules[0].bonded).toBeNull();
  });

  it("fails loudly on a trajectory of other atoms, or of the same atoms in another order", () => {
    expect(() => open(["MODEL 1", ...atoms.slice(0, 20), "ENDMDL"].join("\n"))).toThrow(/20 atoms in a frame, ibuprofen.pdb has 33/);
    expect(() => open(["MODEL 1", ...[...atoms].reverse(), "ENDMDL"].join("\n"))).toThrow(/same order/);
  });

  it("maps every entry in a multi-molecule SDF batch file", () => {
    const aspirin = readFileSync("public/example/aspirin.sdf", "utf8");
    const cholesterol = readFileSync("public/example/cholesterol.sdf", "utf8");
    const batch = `${aspirin.trimEnd()}\n$$$$\n${cholesterol.trimEnd()}\n$$$$\n`;
    const res = analyze(batch, "ligands.sdf", { engine, points: 100 });
    expect(res.molecules).toHaveLength(2);
    expect(res.molecules[0].beads.length).toBeGreaterThan(0);
    expect(res.molecules[1].beads.length).toBeGreaterThan(0);
  });
});
