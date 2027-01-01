import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import runs from "../../validation/gromacs-runs.json";
import account from "../data/provenance.json";
import { ANSWER } from "../lib/provenance";
import { MeasureRows, Models } from "./Models";
import { Built, Checked } from "./Standing";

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
    const rows = [...account.against.answered.rows, ...account.against.all.rows, ...account.against.unseen.answered.rows, ...account.against.unseen.all.rows];
    for (const r of rows) expect(count(html, `${r.theirs.toFixed(1)} %`)).toBeGreaterThanOrEqual(2);
    for (const r of account.comparison.rows) for (const v of [r.random, r.similar, r.other]) expect(count(html, `${v.toFixed(1)} %`)).toBeGreaterThanOrEqual(2);
  });

  it("names on its folds the model that leads a test in place of the one in use, and how many runs finished", () => {
    const { rows } = account.comparison;
    const best = rows.reduce((a, b) => (b.similar > a.similar ? b : a));
    const built = renderToStaticMarkup(createElement(Built));
    if (best.model !== ANSWER) expect(built).toContain(`; ${best.model} leads one test`);
    expect(renderToStaticMarkup(createElement(Checked))).toContain(`${runs.runs.filter((r) => r.mdFinished).length} of ${runs.runs.length} molecules ran to the end`);
  });
});
