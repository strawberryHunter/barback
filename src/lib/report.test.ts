import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canReadPdf, readPdf } from "./testing/reader";
import { analyze } from "./analyze";
import { report } from "./report";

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

  it.skipIf(!canReadPdf())("carries the beads onto a second page rather than dropping them", () => {
    const analysis = analyze(readFileSync("public/example/ATP.pdb", "utf8"), "ATP.pdb", { points: 240 });
    const molecule = analysis.molecules[0];
    expect(molecule.beads.length).toBe(13); // more beads than one page holds under the drawing
    const file = join(mkdtempSync(join(tmpdir(), "barback-report-")), "atp.pdf");
    writeFileSync(file, report(analysis, 0, new Date("2026-12-27T00:00:00Z")));
    const { pages, text: out } = readPdf(file);
    expect(pages).toBe(2);
    expect(out).toContain("BEADS, CONTINUED");
    for (const [k, bead] of molecule.beads.entries()) expect(out, `bead ${k + 1} (${bead.type}) is missing`).toContain(bead.type);
    expect(out).toContain("barback · 2 of 2");
  });

  it.skipIf(!canReadPdf())("holds the name, the beads and the numbers as readable text", () => {
    const analysis = example();
    const file = join(mkdtempSync(join(tmpdir(), "barback-report-")), "report.pdf");
    writeFileSync(file, report(analysis, 0, new Date("2026-12-27T00:00:00Z")));
    const { pages, text: out } = readPdf(file);
    const molecule = analysis.molecules[0];
    expect(pages).toBe(1);
    expect(out).toContain(molecule.name);
    expect(out).toContain(molecule.formula);
    expect(out).toContain(`${molecule.beads.length} Martini 3 beads`);
    for (const bead of molecule.beads) expect(out).toContain(bead.type);
    expect(out).toContain(molecule.sasaAA!.toFixed(2)); // the surface of the atoms, nm^2
    expect(out).toContain(molecule.rgCG!.toFixed(3)); // Rg of the beads, nm
    expect(out).toContain("0.191 nm probe");
  });
});
