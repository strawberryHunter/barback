import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canReadPdf, readPdf } from "./testing/reader";
import { Page, pdf, rgb, textWidth } from "./pdf";

describe("pdf", () => {
  it("writes a file that starts and ends as a PDF", () => {
    const page = new Page(200, 100);
    page.text(10, 50, "Barback", { size: 12, font: "Helvetica-Bold" });
    page.disc(100, 50, 20, { fill: rgb(1, 0, 0), opacity: 0.25 });
    page.line(0, 0, 200, 100);
    page.box(5, 5, 50, 20, { stroke: rgb(0, 0, 1) });
    const bytes = pdf([page], { title: "test" });
    const text = Buffer.from(bytes).toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/Type /Catalog");
    // the cross reference table must point at the objects
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
  });

  it("escapes what a PDF string cannot hold", () => {
    const page = new Page(100, 100);
    page.text(1, 1, "a (b) \\ c → d ² ·");
    const text = Buffer.from(pdf([page])).toString("latin1");
    expect(text).toContain("(a \\(b\\) \\\\ c -> d \\262 \\267)");
  });

  it("writes the signs a report uses as WinAnsi, never as a question mark", () => {
    const page = new Page(100, 100);
    page.text(1, 1, "O\u2212 7.56 \u00b1 0.67 cut\u2026");
    const text = Buffer.from(pdf([page])).toString("latin1");
    expect(text).toContain("(O- 7.56 \\261 0.67 cut\\205)");
    expect(text).not.toContain("?");
  });

  it("measures text so that centring works", () => {
    expect(textWidth("iii", 10)).toBeLessThan(textWidth("WWW", 10));
    expect(textWidth("", 10)).toBe(0);
    expect(textWidth("MMMM", 10, "Courier")).toBeCloseTo(24, 6);
  });

  it.skipIf(!canReadPdf())("is read by a PDF reader", () => {
    const page = new Page(300, 200);
    page.text(20, 150, "1-ethylnaphthalene", { size: 14, font: "Helvetica-Bold" });
    page.text(20, 120, "6 beads", { size: 10 });
    const dir = mkdtempSync(join(tmpdir(), "barback-pdf-"));
    const file = join(dir, "out.pdf");
    writeFileSync(file, pdf([page], { title: "report" }));
    const out = readPdf(file);
    expect(out.text).toContain("1-ethylnaphthalene");
    expect(out.text).toContain("6 beads");
    expect(out.pages).toBe(1);
  });

  it("refuses to write a PDF with no page", () => {
    expect(() => pdf([])).toThrow(/at least one page/);
  });
});
