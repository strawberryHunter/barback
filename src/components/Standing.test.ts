import { describe, expect, it } from "vitest";
import account from "../data/provenance.json";
import { ANSWER, type ComparisonRow, type Provenance } from "../lib/provenance";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { alsoBy, BackBenchmark, backPairs, FEATURES, Features, flow, PROOF, proof, ranking, shortlist, shortName, standing, tiles, TOOLS } from "./Standing";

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
  const checks = {
    sasa: { molecules: 90, median: 0.239, largest: 0.806 },
    back: { molecules: 8, centres: 610, flipped: 0, doubles: 300, turned: 0, threaded: 0 },
    logp: { molecules: 27, estimate: 2.03, simulations: 2.47 },
    speed: { machine: "a machine", rows: [] },
    bonded: null,
    backward: null,
  };

  it("gives one number for each check, with what it was measured on", () => {
    const made = tiles(checks);
    expect(made.map((t) => t.value)).toEqual(["0.24\u00a0%", "0 of 610", "2.0"]);
    expect(made[0].note).toBe("Median of 90 molecules");
    expect(made[2].note).toBe("27 metabolites; published simulations 2.5");
  });

  it("adds the bond and angle check once it was run: angles off before and after, the lengths in the note", () => {
    const made = tiles({
      ...checks,
      bonded: {
        molecules: ["ibuprofen"],
        plain: { length: 0.0071, angle: 12.44, spread: 17.2 },
        measured: { length: 0.0004, angle: 2.21, spread: 0.8 },
      },
    });
    expect(made).toHaveLength(4);
    expect(made[3].value).toBe("12.4\u00b0 to 2.2\u00b0");
    expect(made[3].note).toBe("ibuprofen; lengths 0.007 to 0.000 nm off");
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

describe("the table of features", () => {
  it("has a yes or a no of every tool in every row, and Barback does them all", () => {
    expect(TOOLS[0].name).toBe("Barback");
    for (const f of FEATURES) {
      expect(f.has).toHaveLength(TOOLS.length);
      expect(f.has[0]).toBe(true);
    }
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

describe("proof", () => {
  const shipped = account as Provenance;

  it("reads the four figures of the first screen from the measured account", () => {
    const { unseen } = shipped.against;
    if (!unseen) throw new Error("the shipped account holds no run on molecules Barback never saw");
    const [mapping, surface, centres, library] = proof(shipped);
    expect(mapping.num).toBe(`${unseen.answered.rows[0].ours.toFixed(1)}%`);
    expect(mapping.label).toContain(`on ${unseen.answered.molecules} unseen molecules`);
    expect(mapping.label).toContain(`${shipped.against.tool}: ${unseen.answered.rows[0].theirs.toFixed(1)}%`);
    expect(surface).toEqual({ num: `${shipped.checks.sasa.median.toFixed(2)}%`, label: `Median difference in surface area from gmx sasa, over ${shipped.checks.sasa.molecules} molecules.`, short: "median difference in surface area from gmx sasa" });
    expect(mapping.short).toContain(`(${shipped.against.tool}: ${unseen.answered.rows[0].theirs.toFixed(1)}%)`);
    expect(centres.num).toBe(`${shipped.checks.back.flipped} / ${shipped.checks.back.centres}`);
    expect(library.num).toBe(String(shipped.data.reduce((t, d) => t + (d.count?.molecules ?? 0), 0)));
    expect(PROOF).toEqual(proof(shipped));
  });

  it("follows the account when its numbers change, and falls back to the own library without the unseen run", () => {
    const changed: Provenance = { ...shipped, checks: { ...shipped.checks, sasa: { molecules: 12, median: 1.234, largest: 2 }, back: { ...shipped.checks.back, flipped: 3, centres: 40, molecules: 2 } }, against: { ...shipped.against, unseen: null } };
    const [mapping, surface, centres] = proof(changed);
    expect(mapping.num).toBe(`${shipped.against.answered.rows[0].random.toFixed(1)}%`);
    expect(mapping.label).toContain(`on ${shipped.against.answered.molecules} molecules left out in turn`);
    expect(surface.num).toBe("1.23%");
    expect(centres).toEqual({ num: "3 / 40", label: "Stereocentres flipped after backmapping, over 2 test molecules.", short: "stereocentres flipped on the way back to atoms" });
    expect(mapping.short).toContain("each left out in turn");
  });
});

describe("the benchmark on the way back", () => {
  const side = (flipped: number, turned: number, off: number, bond: number) => ({ centres: 100, flipped, doubles: 40, turned, threaded: 0, off, bond });
  const versus = { tool: "Backward", url: "https://github.com/Tsjerk/Backward", version: "abc", molecules: 8, asked: 80, came: 79, tries: 3, forcefield: "a force field (file)", theirs: side(49, 10, 0.11, 0.006), ours: side(0, 0, 0.088, 0.014) };

  it("turns the counts into the share that came out right, and keeps the distance in nm on a scale of the larger one", () => {
    const [hands, torsions, off] = backPairs(versus);
    expect([hands.ours, hands.theirs, hands.of]).toEqual([100, 51, 100]);
    expect(hands.note).toBe("100 of 100 against 51 of 100. Longer bar is better.");
    expect([torsions.oursText, torsions.theirsText]).toEqual(["100.0\u00a0%", "75.0\u00a0%"]);
    expect([off.ours, off.theirs, off.of]).toEqual([0.088, 0.11, 0.11]);
    expect(off.theirsText).toBe("0.110\u00a0nm");
    expect(off.note).toMatch(/Shorter bar is better/);
  });

  it("refuses a comparison that counted no stereocentre", () => {
    expect(() => backPairs({ ...versus, theirs: { ...versus.theirs, centres: 0 } })).toThrow(/counts no stereocentres/);
  });

  it("draws the card from the measured file: both tools, the runs that gave atoms, and the number where the other tool is better", () => {
    const measured = (account as Provenance).checks.backward;
    if (!measured) throw new Error("src/data/provenance.json holds no comparison on the way back");
    const html = renderToStaticMarkup(createElement(BackBenchmark));
    expect(html).toContain(`>${measured.tool}</a>`);
    expect(html).toContain(`>${measured.came}</span>`);
    expect(html).toContain(`>${measured.theirs.bond.toFixed(3)}</span>`);
    expect(html).toContain(`${measured.ours.centres - measured.ours.flipped} of ${measured.ours.centres}`);
  });
});

describe("the table of tools on a phone", () => {
  it("names the other tools that do a thing too, and says so where there is none or where all do", () => {
    expect(alsoBy([true, false, false, false, false])).toBe("Only Barback");
    expect(alsoBy([true, false, true, true, true])).toBe("Also Backward, CG2AT2, cg2all");
    expect(alsoBy([true, true, true, true, true])).toBe("All of them do");
  });

  it("lists only what Barback does itself, each line with what the table says", () => {
    expect(FEATURES.every((f) => f.has[0])).toBe(true);
    const html = renderToStaticMarkup(createElement(Features));
    for (const f of FEATURES) expect(html).toContain(`>${f.what}</span>`);
    expect(html.split(">Only Barback</span>").length - 1).toBe(FEATURES.filter((f) => !f.has.slice(1).some(Boolean)).length);
  });
});
