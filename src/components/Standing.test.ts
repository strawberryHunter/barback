import { describe, expect, it } from "vitest";
import account from "../data/provenance.json";
import { ANSWER, type ComparisonRow, type Provenance } from "../lib/provenance";
import { ranking, shortName, standing } from "./Standing";

const row = (model: string, similar: number, other: number | null): ComparisonRow => ({ model, ships: model === ANSWER, random: 88, similar, other });

describe("standing", () => {
  const rows = [row("random forest", 80.5, 61.2), row(ANSWER, 77.5, 70.4), row("graph neural network", 77.9, 69.8)];

  it("says who leads a test and whether that is the answer of the page", () => {
    expect(standing(rows, "other")).toEqual({ lead: [ANSWER], best: 70.4, here: 70.4, leads: true });
    expect(standing(rows, "similar")).toEqual({ lead: ["random forest"], best: 80.5, here: 77.5, leads: false });
  });

  it("says nothing where the test was not asked or the answer of the page is not among the rows", () => {
    expect(standing([row("random forest", 80.5, null), row(ANSWER, 77.5, null)], "other")).toBeNull();
    expect(standing([row("random forest", 80.5, 61.2)], "similar")).toBeNull();
  });

  it("finds the answer of the page among the rows that ship", () => {
    const { rows: shipped } = (account as Provenance).comparison;
    expect(standing(shipped, "similar")).not.toBeNull();
    expect(shipped.find((r) => r.model === ANSWER)?.ships).toBe(true);
  });
});

describe("shortName", () => {
  it("drops the name of the force field in front and the file in brackets", () => {
    expect(shortName("Martini 3 small-molecule database")).toBe("Small-molecule database");
    expect(shortName("Martini 3 solvents (martini_v3.0.0_solvents_v1.itp)")).toBe("Solvents");
    expect(shortName("Martini 3 Metabolome")).toBe("Metabolome");
    expect(shortName("FreeSolv")).toBe("FreeSolv");
  });
});

describe("ranking", () => {
  it("orders the kinds of model from the best to the worst of one test, ties by name, and leaves out what was not asked", () => {
    const rows = [row("b", 70, 60), row("a", 70, null), row("c", 80, 65)];
    expect(ranking(rows, "similar")).toEqual([{ model: "c", value: 80 }, { model: "a", value: 70 }, { model: "b", value: 70 }]);
    expect(ranking(rows, "other")).toEqual([{ model: "c", value: 65 }, { model: "b", value: 60 }]);
  });
});
