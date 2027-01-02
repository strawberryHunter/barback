import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BIBTEX, CITE, REFERENCES, RELEASE } from "./citation";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

describe("the citation", () => {
  it("names the version and the day that package.json and CITATION.cff name", () => {
    expect(RELEASE.version).toBe(JSON.parse(read("package.json")).version);
    expect(read("CITATION.cff")).toContain(`version: "${RELEASE.version}"`);
    expect(read("CITATION.cff")).toContain(`date-released: "${RELEASE.date}"`);
    for (const text of [CITE, BIBTEX]) expect(text).toContain(RELEASE.version);
  });

  it("gives each paper once, with something that looks like a DOI", () => {
    expect(new Set(REFERENCES.map((r) => r.doi)).size).toBe(REFERENCES.length);
    for (const r of REFERENCES) expect(r.doi).toMatch(/^10\.\d{4,}\/\S+$/);
  });
});
