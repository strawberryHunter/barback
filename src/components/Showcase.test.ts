import { createElement } from "react";
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REFERENCES } from "../lib/citation";
import { Landing } from "./Landing";
import { Showcase } from "./Showcase";
import { WALK } from "./Walk";

const none = () => undefined;

describe("Showcase", () => {
  const html = renderToStaticMarkup(createElement(Showcase, { onExample: none, onBack: none }));

  it("shows the files and the topology that the engine wrote", () => {
    for (const f of WALK.files) expect(html).toContain(f.name);
    for (const b of WALK.beads) expect(html).toMatch(new RegExp(`\\d+\\s+${b.type}\\s+1`));
  });
});

describe("the first screen", () => {
  const html = renderToStaticMarkup(createElement(Landing, { onOpenFiles: none, onExample: none, onLookup: none, seed: null, onBack: none, onModels: none, onBrowse: none, modelCount: 387, busy: false, isHeld: false, error: "a.pdb was not opened: no atoms."}));

  it("says what went wrong before the two ways in, and where a name is sent", () => {
    expect(html.indexOf("a.pdb was not opened")).toBeGreaterThan(0);
    expect(html.indexOf("a.pdb was not opened")).toBeLessThan(html.indexOf("Choose a structure"));
    expect(html.indexOf("Choose a structure")).toBeLessThan(html.indexOf("Name or SMILES"));
    expect(html).toContain("sent to PubChem");
  });

  it("says what the tool is, then how good it is, what comes out, its limits and how to cite it", () => {
    const at = [">Validation<", ">Output", ">Other programs<", ">Limits<", ">Citation and references<"].map((word) => html.lastIndexOf(word));
    expect(Math.min(...at)).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("numbers its figures and tables without a gap, each with the file its numbers are in", () => {
    for (const kind of ["Figure", "Table"]) {
      const numbers = [...html.matchAll(new RegExp(`<b[^>]*>${kind} (\\d+)\\.</b>`, "g"))].map((m) => Number(m[1]));
      expect(numbers).toEqual(numbers.map((_, k) => k + 1));
      expect(numbers.length).toBeGreaterThan(1);
    }
    const files = [...html.matchAll(/blob\/main\/(validation\/[\w-]+\.json)/g)].map((m) => m[1]);
    expect(files).toHaveLength(5);
    for (const file of files) expect(existsSync(new URL(`../../${file}`, import.meta.url)), file).toBe(true);
  });

  it("gives every reference its DOI", () => {
    for (const r of REFERENCES) expect(html).toContain(`https://doi.org/${r.doi}`);
  });
});
