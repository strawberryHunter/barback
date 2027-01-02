import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILE, figures } from "./figures";

describe("src/data/figures.json", () => {
  const made = figures();

  it("is what scripts/figures.ts makes of the files in validation/", () => {
    expect(JSON.parse(readFileSync(FILE, "utf8"))).toEqual(made);
  });

  it("holds shares inside their intervals, and the same molecules for both programs", () => {
    for (const row of made.agreement.rows)
      for (const e of [row.ours, row.theirs]) {
        expect(e.low).toBeLessThan(e.value);
        expect(e.high).toBeGreaterThan(e.value);
        expect(e.high).toBeLessThanOrEqual(100);
      }
    expect(made.agreement.rows[0].n).toBe(made.agreement.molecules);
    expect(made.back.rows).toHaveLength(8);
  });
});
