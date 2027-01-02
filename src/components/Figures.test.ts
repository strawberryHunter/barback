import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import account from "../data/provenance.json";
import { AgreementPlot, AreaPlot, BackPlot, DATA, LogpPlot, moleculeName, nearest, PANELS, percentOff, rmse, scale } from "./Figures";

const count = (html: string, tag: string) => html.split(`<${tag}`).length - 1;

describe("the small sums of the plots", () => {
  it("scales a value onto the screen, upwards and downwards", () => {
    expect(scale(0, 10, 100, 200)(5)).toBe(150);
    expect(scale(0, 10, 200, 100)(10)).toBe(100);
  });

  it("gives the known root mean square and percentages of a few pairs, and refuses none", () => {
    expect(rmse([[0, 3], [0, -4]])).toBeCloseTo(Math.sqrt(12.5));
    expect(percentOff([[100, 101], [100, 98], [100, 103]])).toEqual({ median: 2, most: 3 });
    expect(percentOff([[100, 101], [100, 98]]).median).toBe(1.5);
    expect(() => rmse([])).toThrow(/no pairs/);
    expect(() => percentOff([])).toThrow(/no pairs/);
  });

  it("finds the dot under the pointer, and none when all are far", () => {
    const dots = [{ px: 0, py: 0 }, { px: 10, py: 0 }];
    expect(nearest(dots, 7, 0, 24)).toBe(1);
    expect(nearest(dots, 90, 90, 24)).toBeNull();
  });

  it("reads the number at the end of a name as the units of a polymer", () => {
    expect(moleculeName("polystyrene8")).toBe("Polystyrene 8-mer");
    expect(moleculeName("cholesterol")).toBe("Cholesterol");
  });
});

describe("the plots", () => {
  it("say the same numbers as the rest of the page", () => {
    expect(percentOff(DATA.area.atomistic).median).toBeCloseTo(account.checks.sasa.median, 2);
    expect(rmse(DATA.logp.map((m) => [m.measured, m.estimate]))).toBeCloseTo(account.checks.logp.estimate, 1);
    expect(DATA.agreement.rows[0].ours.value).toBe(account.against.unseen.answered.rows[0].ours);
  });

  it("draw a dot for every value that was measured, and keep them on the axes", () => {
    const area = renderToStaticMarkup(createElement(AreaPlot));
    expect(count(area, "circle")).toBe(DATA.area.atomistic.length + 1);
    const logp = renderToStaticMarkup(createElement(LogpPlot));
    expect(count(logp, "circle")).toBe(DATA.logp.length + 1);
    expect(renderToStaticMarkup(createElement(AgreementPlot))).toContain(DATA.agreement.rows[0].ours.value.toFixed(1));
    const back = renderToStaticMarkup(createElement(BackPlot));
    const values = PANELS.flatMap((p) => DATA.back.rows.map((r) => p.of(r.ours))).filter((v) => v !== null);
    expect(count(back, "circle")).toBe(values.length + 1);
    for (const p of PANELS)
      for (const r of DATA.back.rows)
        for (const v of [p.of(r.ours), p.of(r.theirs)]) if (v !== null) expect(v).toBeLessThanOrEqual(p.ticks[p.ticks.length - 1]);
  });
});
