import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { current, FILE, text } from "./provenance";

describe("src/data/provenance.json", () => {
  it("is what the shipped files say now (run `npx vite-node scripts/provenance.ts -- write` after changing one)", () => {
    expect(readFileSync(FILE, "utf8")).toBe(text(current()));
  });

  it("describes the five files that ship and the six sources of the library", () => {
    const account = current();
    expect(account.models).toHaveLength(5);
    expect(account.data.filter((d) => d.state === "in the models")).toHaveLength(6);
    expect(account.comparison.rows.filter((r) => r.ships).length).toBeGreaterThanOrEqual(1);
  });
});
