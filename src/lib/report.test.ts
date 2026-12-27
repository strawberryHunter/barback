import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyze } from "./analyze";
import { report } from "./report";

const PYTHON = "/private/tmp/claude-501/s/054846998344/scratchpad/probe/v/bin/python";
const example = () => analyze(readFileSync("public/example/ENAPH.pdb", "utf8"), "ENAPH.pdb", { points: 240 });

describe("report", () => {
  it("writes a PDF for a molecule", () => {
    const bytes = report(example(), 0, new Date("2026-12-27T00:00:00Z"));
    expect(Buffer.from(bytes.slice(0, 8)).toString("latin1")).toBe("%PDF-1.4");
    expect(bytes.length).toBeGreaterThan(2000);
  });

  it("says which molecule it cannot report on", () => {
    expect(() => report(example(), 7)).toThrow(/no molecule 7/);
  });

  it.skipIf(!existsSync(PYTHON))("holds the name, the beads and the numbers as readable text", () => {
    const analysis = example();
    const file = join(mkdtempSync(join(tmpdir(), "beadlens-report-")), "report.pdf");
    writeFileSync(file, report(analysis, 0, new Date("2026-12-27T00:00:00Z")));
    const code = "import sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); print(len(r.pages)); print('\\n'.join(p.extract_text() for p in r.pages))";
    const out = execFileSync(PYTHON, ["-I", "-c", code, file], { encoding: "utf8" });
    const molecule = analysis.molecules[0];
    expect(out.split("\n")[0]).toBe("1"); // one page
    expect(out).toContain(molecule.name);
    expect(out).toContain(molecule.formula);
    expect(out).toContain(`${molecule.beads.length} Martini 3 beads`);
    for (const bead of molecule.beads) expect(out).toContain(bead.type);
    expect(out).toContain(molecule.sasaAA!.toFixed(2)); // the surface of the atoms, nm^2
    expect(out).toContain(molecule.rgCG!.toFixed(3)); // Rg of the beads, nm
    expect(out).toContain("0.191 nm probe");
  });
});
