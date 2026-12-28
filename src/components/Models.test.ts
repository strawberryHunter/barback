import { describe, expect, it } from "vitest";
import type { ComparisonRow } from "../lib/provenance";
import { leaders } from "./Models";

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
