import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import file from "../data/provenance.json";
import { ANSWER, type Provenance } from "../lib/provenance";
import { Engine, model, steps, VERSIONS } from "./Engine";

const account = file as Provenance;
const html = renderToStaticMarkup(createElement(Engine));

describe("the steps of the engine", () => {
  it("names a file of the repository for every step", () => {
    expect(steps().length).toBeGreaterThan(5);
    for (const s of steps()) {
      expect(s.source).toMatch(/^src\/lib\/[\w/]+\.ts$/);
      expect(html).toContain(s.source);
      expect(s.text.length).toBeGreaterThan(80);
    }
  });

  it("takes the counts from the shipped models, and says so when one is gone", () => {
    const mapnet = model("src/data/mapnet.json");
    expect(html).toContain(mapnet.kind);
    expect(html).toContain(mapnet.trainedOn);
    expect(() => model("src/data/nothing.json")).toThrow(/describes no trained model/);
  });
});

describe("the history of the three tests", () => {
  it("runs from the oldest version to the newest, with shares that can be shares", () => {
    expect(VERSIONS.length).toBeGreaterThan(1);
    const order = VERSIONS.map((v) => v.version.split(".").map(Number));
    for (let i = 1; i < order.length; i++) expect(order[i][1]).toBeGreaterThan(order[i - 1][1]);
    for (const v of VERSIONS)
      for (const kind of ["mapping", "type"] as const)
        for (const test of ["random", "similar", "other"] as const) {
          expect(v[kind][test]).toBeGreaterThan(0);
          expect(v[kind][test]).toBeLessThanOrEqual(100);
        }
  });

  it("ends at what this version measures: run `npx vite-node scripts/history.ts -- write` when this fails", () => {
    const last = VERSIONS[VERSIONS.length - 1];
    const row = account.comparison.rows.find((r) => r.model === ANSWER);
    if (!row) throw new Error(`the comparison of models has no row "${ANSWER}"`);
    for (const test of ["random", "similar", "other"] as const) {
      expect(last.mapping[test]).toBe(account.mapping[test]);
      expect(last.type[test]).toBe(row[test]);
    }
  });

  it("shows every version with what it changed", () => {
    for (const v of VERSIONS) {
      expect(html).toContain(v.version);
      expect(html).toContain(v.date);
      expect(html).toContain(v.changed.slice(0, 40));
    }
  });
});
