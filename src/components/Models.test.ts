import { describe, expect, it } from "vitest";
import type { ComparisonRow } from "../lib/provenance";
import { unlikeWords, leaders } from "./Models";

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
