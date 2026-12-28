import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKMAP_USAGE, CG_USAGE, CHECK_USAGE, paint, parseArgs, parseBackArgs, parseCheckArgs, progressLine, run, USAGE } from "./cli";
import { squeezed, withStranger } from "./testing";

describe("the command line", () => {
  it("reads its options and refuses what it does not know", () => {
    const o = parseArgs(["a.pdb", "--out", "dir", "--json", "--predict", "--points", "240", "b.gro"]);
    expect(o).toEqual({ files: ["a.pdb", "b.gro"], out: "dir", json: true, predict: true, points: 240, help: false });
    expect(() => parseArgs(["--nope"])).toThrow(/unknown option --nope/);
    expect(() => parseArgs(["--out"])).toThrow(/--out needs a directory/);
    expect(() => parseArgs(["--points", "3"])).toThrow(/at least 50/);
  });

  it("prints the usage when it is given nothing", () => {
    expect(run([])).toEqual({ text: USAGE, code: 1 });
    expect(run(["--help"]).code).toBe(0);
  });

  it("says what the beads are", () => {
    const { text, code } = run(["public/example/ENAPH.pdb", "--points", "240"]);
    expect(code).toBe(0);
    expect(text).toContain("1-ethylnaphthalene");
    expect(text).toContain("TC5e");
    expect(text).toContain("published: ENAPH");
  }, 60_000);

  it("writes the files and a report", () => {
    const dir = mkdtempSync(join(tmpdir(), "barback-cli-"));
    const { text } = run(["public/example/ENAPH.pdb", "--out", dir, "--points", "240"]);
    expect(text).toContain("wrote ENAPH_mapping.ndx");
    for (const name of ["ENAPH_mapping.ndx", "ENAPH_mapping.map", "ENAPH_cg.itp", "ENAPH_cg.gro", "ENAPH_report.pdf"]) expect(existsSync(join(dir, name)), name).toBe(true);
    expect(readFileSync(join(dir, "ENAPH_cg.itp"), "utf8")).toContain("[ moleculetype ]");
    expect(readFileSync(join(dir, "ENAPH_report.pdf")).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
  }, 60_000);

  it("gives the whole answer as JSON", () => {
    const { text } = run(["public/example/ENAPH.pdb", "--json", "--points", "240"]);
    const summary = JSON.parse(text) as { file: { format: string }; molecules: { beads: unknown[] }[] };
    expect(summary.file.format).toBe("pdb");
    expect(summary.molecules[0].beads).toHaveLength(6);
  }, 60_000);

  const BACK = ["public/example/back/polystyrene-melt.gro", "public/example/back/polystyrene8.pdb", "public/example/back/polystyrene8.map"];

  it("reads the options of the way back and refuses what it does not know", () => {
    expect(parseBackArgs(["a.gro", "--out", "dir", "--target", "amber", "--temperature", "310", "--seed", "4", "--json", "b.map"])).toEqual({ files: ["a.gro", "b.map"], out: "dir", target: "amber", temperature: 310, seed: 4, json: true, help: false });
    expect(parseBackArgs([])).toEqual({ files: [], out: "", target: "charmm", temperature: 300, seed: 1, json: false, help: false });
    expect(() => parseBackArgs(["--target", "gromos"])).toThrow(/--target needs one of charmm, charmm-gui, amber, got gromos/);
    expect(() => parseBackArgs(["--temperature", "0"])).toThrow(/number of K/);
    expect(() => parseBackArgs(["--seed", "1.5"])).toThrow(/whole number/);
    expect(() => parseBackArgs(["--fast"])).toThrow(/unknown option --fast/);
    expect(parseCheckArgs(["a.gro", "--target", "charmm-gui", "--json"])).toEqual({ files: ["a.gro"], target: "charmm-gui", json: true, help: false });
    expect(() => parseCheckArgs(["a.gro", "--out", "dir"])).toThrow(/--out belongs to barback backmap/);
  });

  it("has a help text for every command, and says its version", () => {
    expect(run(["cg", "--help"])).toEqual({ text: CG_USAGE, code: 0 });
    expect(run(["backmap", "--help"])).toEqual({ text: BACKMAP_USAGE, code: 0 });
    expect(run(["back", "-h"])).toEqual({ text: BACKMAP_USAGE, code: 0 });
    expect(run(["check", "--help"])).toEqual({ text: CHECK_USAGE, code: 0 });
    expect(run(["backmap"])).toEqual({ text: BACKMAP_USAGE, code: 1 });
    expect(run(["check"]).code).toBe(1);
    expect(run(["--version"]).text).toMatch(/^barback \d+\.\d+\.\d+$/);
    for (const text of [USAGE, CG_USAGE, BACKMAP_USAGE, CHECK_USAGE]) expect(Math.max(...text.split("\n").map((line) => line.length))).toBeLessThanOrEqual(80);
  });

  it("maps to beads by name: cg is the bare command", () => {
    expect(run(["cg", "public/example/ENAPH.pdb", "--points", "240"])).toEqual(run(["public/example/ENAPH.pdb", "--points", "240"]));
  }, 60_000);

  it("looks, places and ends with 0 when all is well", () => {
    const looked = run(["check", ...BACK]);
    expect(looked.code).toBe(0);
    expect(looked.text).toContain("OK: atoms can be placed on all 1160 beads (5440 atoms).");
    const dir = mkdtempSync(join(tmpdir(), "barback-cli-"));
    const { text, code } = run(["backmap", ...BACK, "--out", dir]);
    expect(code).toBe(0);
    expect(text).toContain("OK: 5440 atoms placed on 1160 beads");
    for (const name of ["atoms.gro", "topol.top", "em.mdp", "relax.mdp", "relax.sh", "report.txt"]) expect(existsSync(join(dir, name)), name).toBe(true);
    const json = JSON.parse(run(["back", ...BACK, "--json", "--seed", "3"]).text) as Record<string, unknown>;
    expect(Object.keys(json)).toEqual(["command", "version", "verdict", "code", "settings", "inputs", "overview", "checks", "report", "molecules", "open", "atoms", "left", "files", "out"]);
    expect([json.verdict, json.code, json.atoms, json.out]).toEqual(["ok", 0, 5440, null]);
    expect(Object.keys(json.molecules as object)).toEqual(["kinds", "flagged", "flaggedInAll"]);
    expect((json.molecules as { flaggedInAll: number }).flaggedInAll).toBe(0);
  }, 120_000);

  it("ends with 2 when something needs a look and with 1 when nothing can be placed", () => {
    const dir = mkdtempSync(join(tmpdir(), "barback-cli-"));
    const strange = join(dir, "polystyrene-melt.gro");
    writeFileSync(strange, withStranger(readFileSync(BACK[0], "utf8")));
    expect(run(["check", strange, BACK[1], BACK[2]]).code).toBe(2);
    expect(run(["backmap", strange, BACK[1], BACK[2]]).code).toBe(2);
    expect(run(["backmap", BACK[1], BACK[2]]).code).toBe(1);
    // every bead is known, so a look at the files says OK; the atoms do not fit, so placing them does not
    const tight = join(dir, "tight.gro");
    writeFileSync(tight, squeezed(readFileSync(BACK[0], "utf8"), 6 * 29, 2));
    expect(run(["check", tight, BACK[1], BACK[2]]).code).toBe(0);
    const placed = run(["backmap", tight, BACK[1], BACK[2]]);
    expect(placed.code).toBe(2);
    expect(placed.text).toMatch(/\n\d+ molecules? to look at/);
    expect(() => run(["backmap", join(dir, "missing.gro")])).toThrow(/missing\.gro cannot be read/);
  }, 120_000);

  it("colours the marks for a terminal and leaves the words alone", () => {
    const painted = paint("  ok    Handedness is kept\n  LOOK  Atoms are not on top of each other\nOK: done\nLOOK: but\nNOTHING: no");
    expect(painted.replace(/\x1b\[[0-9;]*m/g, "")).toBe("  ok    Handedness is kept\n  LOOK  Atoms are not on top of each other\nOK: done\nLOOK: but\nNOTHING: no");
    expect(painted.match(/\x1b\[0m/g)).toHaveLength(5);
    expect([progressLine(0), progressLine(0.5), progressLine(1)]).toEqual(["\rplacing the atoms:   0 %", "\rplacing the atoms:  50 %", "\rplacing the atoms: 100 %\n"]);
  });
});
