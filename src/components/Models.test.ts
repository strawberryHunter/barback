import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import account from "../data/provenance.json";
import { ANSWER, type ComparisonRow, type Provenance } from "../lib/provenance";
import { backRows, BackTotals, leaders, unlikeWords } from "./Models";

const row = (model: string, random: number, similar: number, other: number | null): ComparisonRow => ({ model, ships: false, random, similar, other });

describe("leaders", () => {
  const rows = [row("forest", 87.8, 80.5, 61.3), row("network", 87.8, 77.9, 69.8), row("votes", 87.4, 72.8, 66)];

  it("names the model with the highest number of a test", () => {
    expect(leaders(rows, "similar")).toEqual(["forest"]);
    expect(leaders(rows, "other")).toEqual(["network"]);
  });

  it("names every model of a tie", () => {
    expect(leaders(rows, "random")).toEqual(["forest", "network"]);
  });

  it("names none where the test was not asked", () => {
    expect(leaders([row("forest", 87.8, 80.5, null)], "other")).toEqual([]);
  });
});

describe("unlikeWords", () => {
  it("gives share and number of the beads without an equal one for each test, and leaves out a test that was not run", () => {
    const words = unlikeWords({ random: { beads: 651, right: 71.6 }, similar: { beads: 1377, right: 71.2 }, other: { beads: 461, right: 68.3 } });
    expect(words).toContain("71.6 % of 651 in random folds, 71.2 % of 1,377 with similar molecules left out, 68.3 % of 461 on the other data set.");
    expect(unlikeWords({ random: { beads: 1, right: 0 }, similar: { beads: 1, right: 100 }, other: null })).not.toContain("other data set");
  });
});

describe("the totals of the way back", () => {
  const side = (flipped: number, turned: number, off: number, bond: number) => ({ centres: 100, flipped, doubles: 40, turned, threaded: 0, off, bond });
  const versus = { tool: "Backward", url: "https://github.com/Tsjerk/Backward", version: "abc", molecules: 8, asked: 80, came: 79, tries: 3, forcefield: "a force field (file)", theirs: side(49, 10, 0.11, 0.006), ours: side(0, 0, 0.088, 0.014) };

  it("turns the counts into shares, keeps the distances in nm, and says who is better in each row", () => {
    expect(backRows(versus).map(({ ours, theirs, best }) => [ours, theirs, best])).toEqual([
      ["100 of 100 (100.0\u00a0%)", "51 of 100 (51.0\u00a0%)", "ours"],
      ["40 of 40 (100.0\u00a0%)", "30 of 40 (75.0\u00a0%)", "ours"],
      ["0.088", "0.110", "ours"],
      ["0.014", "0.006", "theirs"],
    ]);
    expect(backRows({ ...versus, theirs: versus.ours }).every((r) => r.best === null)).toBe(true);
  });

  it("refuses a comparison that counted no stereocentre", () => {
    expect(() => backRows({ ...versus, theirs: { ...versus.theirs, centres: 0 } })).toThrow(/counts no stereocentres/);
  });

  it("draws the table from the measured file: both tools, the runs that gave atoms, and the number where the other tool is better in bold", () => {
    const measured = (account as Provenance).checks.backward;
    if (!measured) throw new Error("src/data/provenance.json holds no comparison on the way back");
    const html = renderToStaticMarkup(createElement(BackTotals, { label: "Table 1" }));
    expect(html).toContain(`>${measured.tool}</a>`);
    expect(html).toContain(`gave atoms in ${measured.came} of ${measured.asked} runs`);
    expect(html).toMatch(new RegExp(`font-semibold">${measured.theirs.bond.toFixed(3)}<`));
    expect(html).toContain(`${measured.ours.centres - measured.ours.flipped} of ${measured.ours.centres}`);
  });
});

describe("the answer of the page", () => {
  it("is among the kinds of model that were compared, and ships", () => {
    expect((account as Provenance).comparison.rows.find((r) => r.model === ANSWER)?.ships).toBe(true);
  });
});
