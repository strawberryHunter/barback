import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseArgs, run, USAGE } from "./cli";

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
    const dir = mkdtempSync(join(tmpdir(), "beadlens-cli-"));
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
});
