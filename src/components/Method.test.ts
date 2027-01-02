import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import runs from "../../validation/gromacs-runs.json";
import file from "../data/provenance.json";
import { ANSWER, type Example, type Provenance } from "../lib/provenance";
import { exampleWords, Method, outside, ValidationPages } from "./Method";

const account = file as Provenance;
const html = renderToStaticMarkup(createElement(Method, { dark: false }));

describe("exampleWords", () => {
  const example = (given: string[], sameMapping = true): Example => ({ key: "sm:X", name: "x", sameMapping, beads: given.map((g, k) => ({ atoms: [k], published: "TC5", given: g })) });

  it("counts the right types and names the wrong ones", () => {
    expect(exampleWords(example(["TC5", "TC4", "TC5"]))).toBe("The atoms were cut into the same beads as in the published model. 2 of 3 types are the published ones. TC4 in place of TC5 counts as wrong, however close it is.");
    expect(exampleWords(example(["TC5"]))).toContain("Every type is the published one.");
    expect(exampleWords(example(["TC5"], false))).toContain("cut into other beads");
  });
});

describe("the page on how it was tested", () => {
  it("gives the three tests with the numbers of the results page", () => {
    const row = account.comparison.rows.find((r) => r.model === ANSWER)!;
    for (const key of ["random", "similar", "other"] as const) {
      expect(html).toContain(`${account.asked[key]!.beads.toLocaleString("en-US")} beads of ${account.asked[key]!.molecules} molecules`);
      for (const value of [row[key]!, account.mapping[key]!, account.comparison.unlike[key]!.right]) expect(html).toContain(`>${value.toFixed(1)}</text>`);
    }
  });

  it("shows a real molecule whose answer is not all right, as the benchmark has it", () => {
    expect(account.example.beads.some((b) => b.given !== b.published)).toBe(true);
    for (const b of account.example.beads) expect(html).toContain(`>${b.given}<`);
  });

  it("says what was compared with what, with the measured result, and what none of it shows", () => {
    const rows = outside(account.checks, runs);
    expect(rows.map((r) => r.what)).toEqual(["Surface area", "Beads back to atoms", "log P", "Does the model run?", "Bond lengths and angles"]);
    expect(rows[0].result).toContain(`${account.checks.sasa.median.toFixed(2)} %`);
    expect(rows[3].result).toContain(`${runs.runs.filter((r) => r.mdFinished).length} of ${runs.runs.length}`);
    expect(outside({ ...account.checks, bonded: null }, runs)).toHaveLength(4);
    expect(html).toContain("What these tests do not show");
  });
});

describe("ValidationPages", () => {
  it("marks the page that is shown", () => {
    const nav = renderToStaticMarkup(createElement(ValidationPages, { view: "method", onView: () => {} }));
    expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
    expect(nav).toMatch(/aria-current="page"[^>]*>How it was tested</);
  });
});
