import { describe, expect, it } from "vitest";
import account from "../data/provenance.json";
import type { Provenance } from "../lib/provenance";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { alsoBy, FEATURES, Features, shortName, TOOLS } from "./Standing";

describe("shortName", () => {
  it("drops the name of the force field in front and the file in brackets", () => {
    expect(shortName("Martini 3 small-molecule database")).toBe("Small-molecule database");
    expect(shortName("Martini 3 solvents (martini_v3.0.0_solvents_v1.itp)")).toBe("Solvents");
    expect(shortName("Martini 3 Metabolome")).toBe("Metabolome");
    expect(shortName("FreeSolv")).toBe("FreeSolv");
  });
});

describe("the table of features", () => {
  it("has a yes or a no of every tool in every row, and says what Barback does not do", () => {
    expect(TOOLS[0].name).toBe("Barback");
    for (const f of FEATURES) {
      expect(f.has).toHaveLength(TOOLS.length);
      expect(f.has.some(Boolean)).toBe(true);
    }
    expect(FEATURES.filter((f) => !f.has[0]).map((f) => f.what)).toEqual(["Relaxes the atoms with a force field"]);
  });

  it("gives the other tools what they do: each goes one way, all have a command line, none takes any molecule back from one structure", () => {
    const row = (word: string) => FEATURES.find((f) => f.what.includes(word))!.has;
    expect(TOOLS.map((t) => t.name)).toEqual(["Barback", (account as Provenance).against.tool, "Backward", "CG2AT2", "cg2all"]);
    expect(row("Atoms to Martini 3")).toEqual([true, true, false, false, false]);
    expect(row("Beads back to atoms")).toEqual([true, false, true, true, true]);
    expect(row("from one structure")).toEqual([true, false, false, false, false]);
    expect(row("Command line")).toEqual([true, true, true, true, true]);
  });

  it("draws a row for each feature and says yes or no in words too", () => {
    const html = renderToStaticMarkup(createElement(Features));
    expect(html.match(/<tr/g)).toHaveLength(FEATURES.length + 1);
    expect(html.match(/>yes</g)).toHaveLength(FEATURES.flatMap((f) => f.has).filter(Boolean).length);
    expect(html.match(/>no</g)).toHaveLength(FEATURES.flatMap((f) => f.has).filter((yes) => !yes).length);
  });
});

describe("the table of tools on a phone", () => {
  it("names the other tools that do a thing too, and says so where there is none or where all do", () => {
    expect(alsoBy([true, false, false, false, false])).toBe("Only Barback");
    expect(alsoBy([true, false, true, true, true])).toBe("Also Backward, CG2AT2, cg2all");
    expect(alsoBy([true, true, true, true, true])).toBe("All of them do");
    expect(alsoBy([false, false, true, true, false])).toBe("Not Barback; Backward, CG2AT2");
  });

  it("gives every line of the table with the programs that do it", () => {
    const html = renderToStaticMarkup(createElement(Features));
    for (const f of FEATURES) expect(html).toContain(`>${f.what}</span>`);
    expect(html.split(">Only Barback</span>").length - 1).toBe(FEATURES.filter((f) => !f.has.slice(1).some(Boolean)).length);
  });
});
