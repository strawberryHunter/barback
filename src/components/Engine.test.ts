import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import file from "../data/provenance.json";
import { ANSWER, type Provenance } from "../lib/provenance";
import { Engine, fell, model, scaleOf, steps, VERSIONS, type VersionRow } from "./Engine";

const account = file as Provenance;
const html = renderToStaticMarkup(createElement(Engine, { dark: false, onOpen: () => undefined }));

describe("the steps of the engine", () => {
  it("names files of the repository that exist for every step", () => {
    expect(steps().length).toBeGreaterThan(4);
    for (const s of steps()) {
      for (const source of s.sources) {
        expect(existsSync(new URL(`../../${source}`, import.meta.url)), source).toBe(true);
        expect(html).toContain(source);
      }
      // short beside the figure, the rest behind a line to press
      expect(s.brief.length).toBeLessThan(260);
      expect(s.more.length).toBeGreaterThan(60);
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

  it("shows every version with what it changed, and every number of both measures in the charts", () => {
    for (const v of VERSIONS) {
      expect(html).toContain(v.version);
      expect(html).toContain(v.date);
      expect(html).toContain(v.changed.slice(0, 40));
      for (const kind of ["mapping", "type"] as const) for (const test of ["random", "similar", "other"] as const) expect(html).toContain(`>${v[kind][test].toFixed(1)}</text>`);
    }
  });
});

describe("fell", () => {
  const row = (version: string, mapping: VersionRow["mapping"], type: VersionRow["type"]): VersionRow => ({ version, commit: "", date: "", changed: "", over: null, mapping, type });
  const before = row("1", { random: 70, similar: 50, other: 60 }, { random: 90, similar: 80, other: 70 });

  it("names every test that the last version lost, with both numbers", () => {
    expect(fell([before, row("2", { random: 71, similar: 50, other: 58.5 }, { random: 89, similar: 81, other: 70 })])).toEqual([
      "Mappings in the \u201cOther library\u201d test went down, from 60.0 to 58.5 %.",
      "Bead types in the \u201cRandom\u201d test went down, from 90.0 to 89.0 %.",
    ]);
  });

  it("says nothing when none fell, or when there is only one version", () => {
    expect(fell([before, before])).toEqual([]);
    expect(fell([before])).toEqual([]);
  });

  it("is told on the page for the shipped versions", () => {
    for (const sentence of fell(VERSIONS)) expect(html).toContain(sentence);
  });

  it("lists what changed with the newest version first", () => {
    const places = VERSIONS.map((v) => html.indexOf(v.changed.slice(0, 30)));
    expect(places.every((p) => p >= 0)).toBe(true);
    expect(places).toEqual([...places].sort((x, y) => y - x));
  });
});

describe("scaleOf", () => {
  it("leaves room above and below the numbers, and never leaves 0 to 100", () => {
    expect(scaleOf([43.3, 77.5])).toEqual({ low: 35, high: 85 });
    expect(scaleOf([1, 99.5])).toEqual({ low: 0, high: 100 });
  });

  it("fails on what is no share", () => {
    expect(() => scaleOf([70, 120])).toThrow(/0 to 100/);
    expect(() => scaleOf([])).toThrow(/0 to 100/);
  });
});
