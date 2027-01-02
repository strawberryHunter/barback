import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import runs from "../../validation/gromacs-runs.json";
import file from "../data/provenance.json";
import type { Provenance } from "../lib/provenance";
import { leaders, MeasureRows, Models, Runs } from "./Models";

const account = file as Provenance;
const count = (html: string, part: string) => html.split(part).length - 1;

describe("the validation on a phone", () => {
  it("writes each number of a row beside its name, and says when a model was not asked", () => {
    const html = renderToStaticMarkup(createElement(MeasureRows, { rows: [{ title: "Same mapping", values: [{ name: "Barback", value: 62.34, strong: true }, { name: "Other", value: null }] }] }));
    expect(html).toContain("Same mapping");
    expect(html).toContain("62.3 %");
    expect(html).toContain("not asked");
  });

  it("holds every number of the full tables in its lists too", () => {
    const html = renderToStaticMarkup(createElement(Models));
    const { unseen, answered, all } = account.against;
    for (const r of [...answered.rows, ...all.rows, ...(unseen ? [...unseen.answered.rows, ...unseen.all.rows] : [])]) {
      expect(html).toContain(`>${r.theirs.toFixed(1)} %</span>`);
      expect(html).toContain(`>${r.theirs.toFixed(1)}</td>`);
    }
    for (const r of account.comparison.rows)
      for (const v of [r.random, r.similar, r.other])
        if (v !== null) {
          expect(html).toContain(`>${v.toFixed(1)} %</span>`);
          expect(html).toContain(`${v.toFixed(1)}</td>`);
        }
  });

  it("names the model that leads each test, also when it is not the one in use, and how many runs finished", () => {
    const html = renderToStaticMarkup(createElement(Models));
    for (const test of ["random", "similar", "other"] as const) expect(html).toContain(`: ${leaders(account.comparison.rows, test).join(" and ")}.`);
    expect(renderToStaticMarkup(createElement(Runs))).toContain(`${runs.runs.filter((r) => r.mdFinished).length} of ${runs.runs.length} molecules ran to the end`);
  });

  it("folds all but the two comparisons with other programs", () => {
    const html = renderToStaticMarkup(createElement(Models));
    expect(count(html, 'aria-expanded="false"')).toBe(6);
    expect(html).toContain("Figure 5.");
  });
});
