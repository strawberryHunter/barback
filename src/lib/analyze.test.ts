import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze, analyzePublished } from "./analyze";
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
