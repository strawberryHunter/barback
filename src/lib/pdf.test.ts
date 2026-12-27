import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Page, pdf, rgb, textWidth } from "./pdf";

/** A PDF reader to check the file with; where it is missing the test says so instead of passing quietly. */
const PYTHON = "/private/tmp/claude-501/s/054846998344/scratchpad/probe/v/bin/python";

describe("pdf", () => {
  it("writes a file that starts and ends as a PDF", () => {
    const page = new Page(200, 100);
    page.text(10, 50, "BeadLens", { size: 12, font: "Helvetica-Bold" });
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

  it("measures text so that centring works", () => {
    expect(textWidth("iii", 10)).toBeLessThan(textWidth("WWW", 10));
    expect(textWidth("", 10)).toBe(0);
    expect(textWidth("MMMM", 10, "Courier")).toBeCloseTo(24, 6);
  });

  it.skipIf(!existsSync(PYTHON))("is read by a PDF reader", () => {
    const page = new Page(300, 200);
    page.text(20, 150, "1-ethylnaphthalene", { size: 14, font: "Helvetica-Bold" });
    page.text(20, 120, "6 beads", { size: 10 });
    const dir = mkdtempSync(join(tmpdir(), "beadlens-pdf-"));
    const file = join(dir, "out.pdf");
    writeFileSync(file, pdf([page], { title: "report" }));
    const code = `import sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); print(len(r.pages)); print(r.pages[0].extract_text())`;
    const out = execFileSync(PYTHON, ["-I", "-c", code, file], { encoding: "utf8" });
    expect(out).toContain("1-ethylnaphthalene");
    expect(out).toContain("6 beads");
    expect(out.split("\n")[0]).toBe("1");
  });

  it("refuses to write a PDF with no page", () => {
    expect(() => pdf([])).toThrow(/at least one page/);
  });
});
