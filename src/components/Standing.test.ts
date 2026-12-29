import { describe, expect, it } from "vitest";
import account from "../data/provenance.json";
import { ANSWER, type ComparisonRow, type Provenance } from "../lib/provenance";
import { flow, ranking, shortlist, shortName, standing, tiles } from "./Standing";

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

describe("flow", () => {
  const { models } = account as Provenance;

  it("gives the three steps of the page, each with what its model learned from", () => {
    const steps = flow(models);
    expect(steps.map((s) => `${s.from} > ${s.to}`)).toEqual(["Your atoms > Beads", "Beads > Bead types", "Bead types > log P"]);
    for (const s of steps) expect(s.learned).toMatch(/^\d+ /);
    expect(steps.map((s) => s.learned).join("|")).not.toMatch(/ (with|of) /);
  });

  it("fails when a model is gone or is no longer the kind the first screen names", () => {
    expect(() => flow(models.filter((m) => !m.file.endsWith("logp.json")))).toThrow(/logp\.json/);
    expect(() => flow(models.map((m) => (m.file.endsWith("typenet.json") ? { ...m, kind: "random forest" } : m)))).toThrow(/random forest/);
  });
});

describe("tiles", () => {
  it("gives one number for each check, with what it was measured on", () => {
    const made = tiles({
      sasa: { molecules: 90, median: 0.239, largest: 0.806 },
      back: { molecules: 8, centres: 610, flipped: 0, doubles: 300, turned: 0, threaded: 0 },
      logp: { molecules: 27, estimate: 2.03, simulations: 2.47 },
      speed: { machine: "a machine", rows: [] },
    });
    expect(made.map((t) => t.value)).toEqual(["0.24\u00a0%", "0 of 610", "2.0"]);
    expect(made[0].note).toBe("Median of 90 molecules");
    expect(made[2].note).toBe("27 metabolites; published simulations 2.5");
  });
});

describe("shortlist", () => {
  const rows = [row("a", 1, 50), row("b", 1, 60), row("c", 1, 70), row(ANSWER, 1, 40)];

  it("keeps the best of a test and adds the answer of the page with its true place", () => {
    expect(shortlist(rows, "other", 2)).toEqual([
      { model: "c", value: 70, place: 1 },
      { model: "b", value: 60, place: 2 },
      { model: ANSWER, value: 40, place: 4 },
    ]);
  });

  it("does not list the answer of the page twice when it is among the best", () => {
    expect(shortlist(rows, "other", 4).filter((r) => r.model === ANSWER)).toHaveLength(1);
  });
});
