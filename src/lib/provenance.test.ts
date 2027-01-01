import { describe, expect, it } from "vitest";
import { backVersus, bondedOf, checksOf, exampleOf, gather, OTHER_DATA, publishedModels, versus, type BackRow, type Shipped } from "./provenance";

/** A library of three molecules from two sources, with made-up test results. */
function small(): Shipped {
  const source = (title: string) => ({ title, url: `https://example.org/${title}`, commit: "0123456789abcdef", licence: "Apache-2.0", cite: "A. Author, 2026" });
  const row = (value: number) => ({ "same type, %": value });
  return {
    library: { sources: { sm: source("small"), met: source("metabolome") }, molecules: [
        { src: "sm", id: "CUME", name: "cumene", beads: [["TN1", [0, 1]], ["TC5", [2, 3]]] },
        // the second bead has no atoms of its own: a site placed from other beads, which is not counted
        { src: "sm", beads: [["C1", [0, 1, 2, 3]], ["TC5", [], { v: 1 }]] },
        { src: "met", beads: [["P2", [0, 1]], ["SP1", [2, 3, 4]], ["Q5", [5]]] },
      ],
    },
    typenet: { hidden: 48, layers: 4, networks: [0, 0, 0], types: ["C1", "P2"], trained: { beads: 6, molecules: 3 } },
    typetrees: { trees: [0, 0], columns: [1, 2, 3], types: ["C1", "P2"], trained: { beads: 6, molecules: 3 } },
    mapnet: { hidden: 48, layers: 3, networks: [0, 0, 0, 0, 0], trained: { molecules: 3 } },
    split: { random: { molecules: 342, network: 75, weights: 69 }, similar: { molecules: 342, network: 50, weights: 43 } },
    logp: { trained: 1, loo: { rmse: 3.68, r2: 0.899 } },
    benchmark: {
      random: { "the same, by the votes alone, %": 87.4, "the same, by the network alone, %": 87.8, "the same, by the trees alone, %": 86.5, "beads unlike every bead learned from": 651, molecules: 383, beads: 2154, "molecules asked for their mapping": 342, "same type for those, %": 71.6, "same type for the published atoms, %": 88.3, "same mapping, % of molecules": 69.3 },
      similar: { "the same, by the votes alone, %": 72.8, "the same, by the network alone, %": 77.9, "the same, by the trees alone, %": 79.9, "beads unlike every bead learned from": 1377, molecules: 383, beads: 2154, "molecules asked for their mapping": 342, "same type for those, %": 71.2, "same type for the published atoms, %": 78.1, "same mapping, % of molecules": 45.6 },
      external: { "the same, by the votes alone, %": 66, "the same, by the network alone, %": 69.8, "the same, by the trees alone, %": 60.5, "beads unlike every bead learned from": 461, molecules: 172, beads: 547, "molecules asked for their mapping": 172, "same type for those, %": 68.3, "same type for the published atoms, %": 70.4, "same mapping, % of molecules": 59.3 },
    },
    similarRows: [{ id: "sm:CUME", sameMapping: true, types: [{ published: "TN1", given: "TN2" }, { published: "TC5", given: "TC5" }] }],
    comparison: {
      beads: 6,
      molecules: 3,
      types: 2,
      folds: {
        // an older file also copied the shipped answers in: such a row is not read, the benchmark is
        random: { "random forest": row(87.8), "random forest, 50 % of the training molecules": row(84.3), "graph neural network (ships)": row(1) },
        similar: { "random forest": row(80.5), "random forest, 50 % of the training molecules": row(74.2), "graph neural network (ships)": row(1) },
        external: { "random forest": row(61.3) },
      },
      "external beads": { asked: 547 },
    },
    automartini: { random: versusSets("random", 62, 61.9, 66.5, 70), similar: versusSets("similar", 56.1, 47.4, 51.8, 49.5) },
    sasa: { "aa 960 points": { molecules: 90, "median % difference": 0.239, "largest % difference": 0.806 }, "cg 960 points": { molecules: 64, "median % difference": 0.165, "largest % difference": 0.722 } },
    backmap: [
      { hands: { count: 80, wrong: 0 }, doubles: { count: 0, wrong: 0 }, threaded: 0 },
      { hands: { count: 10, wrong: 1 }, doubles: { count: 20, wrong: 2 }, threaded: 3 },
    ],
    measured: { experiment: { molecules: 27, rmse: 2.03 }, simulationsAgainstExperiment: { molecules: 27, rmse: 2.47 } },
    timing: { machine: "a laptop", rows: [{ molecule: "ibuprofen (15)", medianMs: 38.4 }] },
    kB: { library: 187, typenet: 397, typetrees: 195, mapnet: 366, logp: 30 },
  };
}

/** The two sets of molecules of one kind of fold, as scripts/compare_automartini.ts writes them. */
function versusSets(fold: string, mapping: number, both: number, mappingAll: number, bothAll: number) {
  const line = (same: number, right: number) => ({ "same mapping, % of molecules": same, "published beads found, %": 50, "atoms and type both right, % of beads": right, "right type among the beads found, %": 50 });
  return {
    "where Auto-MartiniM3 gave a model": { molecules: 171, "Auto-MartiniM3": line(26.3, 17.4), [`Barback, molecule left out (${fold} folds)`]: line(mapping, both) },
    "all molecules of at most 25 heavy atoms": { molecules: 284, "Auto-MartiniM3": line(15.8, 9.2), [`Barback, molecule left out (${fold} folds)`]: line(mappingAll, bothAll) },
  };
}

describe("gather", () => {
  it("counts the molecules and beads of every source of the library", () => {
    const data = gather(small()).data;
    expect(data.slice(0, 2).map((d) => [d.name, d.holds, d.state, d.commit])).toEqual([
      ["small", "2 small molecules (3 beads)", "in the models", "0123456"],
      ["metabolome", "1 metabolites (3 beads)", "in the models", "0123456"],
    ]);
    expect(data[0].use).toBe("Read into the library of published models; the mapping network, the type network and the type trees learned from it.");
    expect(data[1].use).toContain("The partition estimate is fitted on its simulated transfer free energies.");
    expect(data.slice(2)).toEqual(OTHER_DATA);
    expect(publishedModels(data)).toBe(3);
  });

  it("says for every trained model what it was trained on and how it tests", () => {
    const models = gather(small()).models;
    expect(models.map((m) => m.file)).toEqual(["src/data/library.json", "src/data/mapnet.json", "src/data/typenet.json", "src/data/typetrees.json", "src/data/logp.json"]);
    expect(models[0].trainedOn).toBe("3 published models, 6 beads");
    expect(models[1].kind).toBe("graph neural network that scores every way to cover the molecule, 5 networks of 3 layers of 48");
    expect(gather(small()).split.similar).toEqual({ molecules: 342, network: 50, weights: 43 });
    expect(models[1].tested).toContain("69.3 % of molecules in random folds, 45.6 % when similar molecules are left out, 59.3 % on the other data set");
    expect(models[2].kind).toBe("graph neural network, 3 networks of 4 layers of 48, 2 types");
    expect(models[2].tested).toContain("87.8 % of beads as published in random folds, 77.9 %");
    expect(models[3].kind).toBe("2 extremely randomized decision trees on 3 counts of atoms in and around the bead, 2 types");
    expect(models[3].tested).toContain("86.5 % of beads as published in random folds, 79.9 %");
    expect(models[4].tested).toContain("3.7 kJ/mol");
  });

  it("orders the compared models by the test that leaves similar molecules out, and leaves the learning curve out", () => {
    const { rows, otherBeads, unlike } = gather(small()).comparison;
    expect(rows).toEqual([
      { model: "random forest", ships: false, random: 87.8, similar: 80.5, other: 61.3 },
      { model: "randomized trees on counts of atoms", ships: true, random: 86.5, similar: 79.9, other: 60.5 },
      { model: "network and trees together", ships: true, random: 88.3, similar: 78.1, other: 70.4 },
      { model: "graph neural network", ships: true, random: 87.8, similar: 77.9, other: 69.8 },
      { model: "votes of similar published beads", ships: false, random: 87.4, similar: 72.8, other: 66 },
    ]);
    expect(otherBeads).toBe(547);
    expect(unlike).toEqual({ random: { beads: 651, right: 71.6 }, similar: { beads: 1377, right: 71.2 }, other: { beads: 461, right: 68.3 } });
  });

  it("gives no number for the other data set when it was not asked", () => {
    const shipped = small();
    delete shipped.comparison.folds.external;
    delete shipped.comparison["external beads"];
    const { rows, otherBeads } = gather(shipped).comparison;
    expect(rows.map((r) => r.other)).toEqual([null, null, null, null, null]);
    expect(otherBeads).toBeNull();
  });

  it("says how much each test asked, and shows one molecule with both answers", () => {
    const { asked, example } = gather(small());
    expect(asked.similar).toEqual({ molecules: 383, beads: 2154, mappings: 342 });
    expect(asked.other).toEqual({ molecules: 172, beads: 547, mappings: 172 });
    expect(example).toEqual({ key: "sm:CUME", name: "cumene", sameMapping: true, beads: [{ atoms: [0, 1], published: "TN1", given: "TN2" }, { atoms: [2, 3], published: "TC5", given: "TC5" }] });
  });

  it("refuses an example that was tested on other beads, or not at all", () => {
    const { library, similarRows } = small();
    expect(() => exampleOf("sm:CUME", library, [{ ...similarRows[0], types: [{ published: "C1", given: "C1" }] }])).toThrow(/other beads than the library has/);
    expect(() => exampleOf("sm:CUME", library, [])).toThrow(/not in the benchmark/);
    expect(() => exampleOf("sm:NONE", library, similarRows)).toThrow(/not in the library/);
  });

  it("refuses a library whose molecule comes from a source it does not describe", () => {
    const shipped = small();
    shipped.library.molecules.push({ src: "lip", beads: [["C1", [0]]] });
    expect(() => gather(shipped)).toThrow(/comes from "lip"/);
  });

  it("refuses a benchmark that lacks one of the answers of the page", () => {
    const shipped = small();
    delete shipped.benchmark.similar["the same, by the network alone, %"];
    expect(() => gather(shipped)).toThrow(/the similar benchmark has no "the same, by the network alone, %"/);
  });

  it("refuses a comparison that lacks a model in one test", () => {
    const shipped = small();
    delete shipped.comparison.folds.similar["random forest"];
    expect(() => gather(shipped)).toThrow(/no "same type, %" for "random forest" in the similar test/);
  });
});

describe("what the first screen draws", () => {
  it("counts the molecules and beads of each source and how often the published mapping comes back", () => {
    const account = gather(small());
    expect(account.data.filter((d) => d.state === "in the models").map((d) => d.count)).toEqual([{ molecules: 2, beads: 3 }, { molecules: 1, beads: 3 }]);
    expect(account.data.filter((d) => d.state !== "in the models").every((d) => d.count === undefined)).toBe(true);
    expect(account.mapping).toEqual({ random: 69.3, similar: 45.6, other: 59.3 });
  });
});

describe("versus", () => {
  it("lays the other tool and Barback side by side, where the tool gave a model and over all it was asked for", () => {
    const against = versus(small().automartini);
    expect(against.tool).toBe("Auto-MartiniM3");
    expect(against.answered).toEqual({
      molecules: 171,
      rows: [
        { measure: "Molecules with the published mapping", theirs: 26.3, random: 62, similar: 56.1 },
        { measure: "Beads with the published atoms and type", theirs: 17.4, random: 61.9, similar: 47.4 },
      ],
    });
    expect(against.all.molecules).toBe(284);
    expect(against.all.rows[1]).toEqual({ measure: "Beads with the published atoms and type", theirs: 9.2, random: 70, similar: 49.5 });
    expect(against.unseen).toBeNull();
    expect(gather(small()).against).toEqual(against);
  });

  it("adds the molecules Barback never saw when they were run, and refuses half of them", () => {
    const line = (same: number, right: number) => ({ "same mapping, % of molecules": same, "atoms and type both right, % of beads": right });
    const unseen = {
      runs: { model: 154 },
      "where Auto-MartiniM3 gave a model": { molecules: 154, "Auto-MartiniM3": line(36.4, 17.2), "Barback, data set in none of its models": line(62.3, 46.5) },
      "all molecules of at most 25 heavy atoms": { molecules: 166, "Auto-MartiniM3": line(33.7, 15.4), "Barback, data set in none of its models": line(60.2, 45) },
    };
    const against = versus({ ...small().automartini, unseen });
    expect(against.unseen!.answered).toEqual({
      molecules: 154,
      rows: [
        { measure: "Molecules with the published mapping", theirs: 36.4, ours: 62.3 },
        { measure: "Beads with the published atoms and type", theirs: 17.2, ours: 46.5 },
      ],
    });
    expect(against.unseen!.all.molecules).toBe(166);
    const { "all molecules of at most 25 heavy atoms": _, ...half } = unseen;
    expect(() => versus({ ...small().automartini, unseen: half })).toThrow(/never saw has no "all molecules of at most 25 heavy atoms"/);
  });

  it("refuses a file that lacks a set, a tool or a count, and folds that count different molecules", () => {
    const noSet = small().automartini;
    delete noSet.similar["all molecules of at most 25 heavy atoms"];
    expect(() => versus(noSet)).toThrow(/no "all molecules of at most 25 heavy atoms" in the similar folds/);

    const noTool = small().automartini;
    delete noTool.random["where Auto-MartiniM3 gave a model"]["Auto-MartiniM3"];
    expect(() => versus(noTool)).toThrow(/no line of "Auto-MartiniM3" in the random folds/);

    const noCount = small().automartini;
    delete (noCount.similar["where Auto-MartiniM3 gave a model"]["Barback, molecule left out (similar folds)"] as Record<string, number>)["same mapping, % of molecules"];
    expect(() => versus(noCount)).toThrow(/no "same mapping, % of molecules" for Barback with similar molecules left out/);

    const uneven = small().automartini;
    uneven.similar["where Auto-MartiniM3 gave a model"].molecules = 170;
    expect(() => versus(uneven)).toThrow(/do not count the same molecules/);
  });
});

describe("checksOf", () => {
  it("adds up what came out wrong over the molecules and takes the surface check of atoms at the points of the page", () => {
    const { sasa, backmap, measured, timing } = small();
    expect(checksOf(sasa, backmap, measured, timing)).toEqual({
      sasa: { molecules: 90, median: 0.239, largest: 0.806 },
      back: { molecules: 2, centres: 90, flipped: 1, doubles: 20, turned: 2, threaded: 3 },
      logp: { molecules: 27, estimate: 2.03, simulations: 2.47 },
      speed: { machine: "a laptop", rows: [{ molecule: "ibuprofen (15)", ms: 38.4 }] },
      bonded: null,
      backward: null,
    });
  });

  it("takes the bond and angle check as means over its molecules, with and without the measured terms", () => {
    const run = (molecule: string, plain: [number, number, number], measured: [number, number, number]) => ({
      molecule,
      "the model as Barback writes it": { "length off, nm (mean of the absolute differences of the means)": plain[0], "angle off, degrees (mean of the absolute differences of the means)": plain[1], "spread of the angles off, degrees": plain[2] },
      "with the measured lengths, angles and force constants": { "length off, nm (mean of the absolute differences of the means)": measured[0], "angle off, degrees (mean of the absolute differences of the means)": measured[1], "spread of the angles off, degrees": measured[2] },
    });
    const made = bondedOf([run("ibuprofen", [0.008, 12, 18], [0, 2, 1]), run("hexadecane", [0.004, 8, 10], [0.002, 4, 3])]);
    expect(made.molecules).toEqual(["ibuprofen", "hexadecane"]);
    expect(made.plain.length).toBeCloseTo(0.006, 6);
    expect(made.plain.angle).toBeCloseTo(10, 6);
    expect(made.plain.spread).toBeCloseTo(14, 6);
    expect(made.measured).toEqual({ length: 0.001, angle: 3, spread: 2 });
    const { sasa, backmap, measured, timing } = small();
    expect(checksOf(sasa, backmap, measured, timing, [run("ibuprofen", [0.008, 12, 18], [0, 2, 1])]).bonded?.plain.angle).toBe(12);
  });

  it("refuses a bond and angle check without a molecule or without one of its numbers", () => {
    expect(() => bondedOf([])).toThrow(/holds no molecule/);
    expect(() => bondedOf([{ molecule: "ibuprofen", "the model as Barback writes it": {}, "with the measured lengths, angles and force constants": {} }])).toThrow(/ibuprofen has no "length off, nm"/);
  });

  it("refuses a surface check without the atoms, an empty check of the atoms put back, and uneven sets against experiment", () => {
    const { sasa, backmap, measured, timing } = small();
    expect(() => checksOf({ "cg 960 points": sasa["cg 960 points"] }, backmap, measured, timing)).toThrow(/no "aa 960 points"/);
    expect(() => checksOf(sasa, [], measured, timing)).toThrow(/holds no molecule/);
    expect(() => checksOf(sasa, backmap, { ...measured, simulationsAgainstExperiment: { molecules: 26, rmse: 2.47 } }, timing)).toThrow(/not compared with experiment on the same molecules/);
    expect(() => checksOf(sasa, backmap, measured, { machine: "a laptop", rows: [] })).toThrow(/timing holds no molecule/);
  });
});

describe("the data that gave no bead type", () => {
  it("never claims to be in the models, and says for each set what is done with it", () => {
    for (const d of OTHER_DATA) {
      expect(d.state).not.toBe("in the models");
      expect(d.use.length).toBeGreaterThan(40);
      expect(d.url).toMatch(/^https:\/\/github\.com\//);
    }
  });

  it("says that FreeSolv took part in training the type network, and names its authors", () => {
    const freesolv = OTHER_DATA.find((d) => d.name === "FreeSolv");
    expect(freesolv?.state).toBe("helped in training");
    expect(freesolv?.licence).toBe("CC BY 4.0");
    expect(freesolv?.cite).toMatch(/Mobley/);
    expect(gather(small()).models.find((m) => m.name === "Type network")?.trainedOn).toMatch(/471 FreeSolv molecules/);
  });
});

describe("backVersus", () => {
  const line = (name: string, off: number, bond: number, hands: [number, number], doubles: [number, number], threaded = 0): BackRow => ({ name, off: { mean: off }, bond, hands: { count: hands[0], wrong: hands[1] }, doubles: { count: doubles[0], wrong: doubles[1] }, threaded });
  const file = (): NonNullable<Shipped["backward"]> => ({
    tool: "Backward",
    version: "abc of 2023-09-27",
    tries: 3,
    forcefield: "a force field",
    runs: { asked: 20, came: 19 },
    molecules: [line("ibuprofen", 0.092, 0.003, [10, 2], [20, 20]), line("sucrose", 0.112, 0.004, [81, 40], [0, 0], 1)],
    barback: [line("ibuprofen", 0.09, 0.005, [10, 0], [20, 0]), line("sucrose", 0.096, 0.013, [90, 0], [0, 0])],
  });

  it("adds up both sides over the molecules, with the mean distance from the answer and the largest bond error in nm", () => {
    const made = backVersus(file());
    expect(made.theirs).toEqual({ centres: 91, flipped: 42, doubles: 20, turned: 20, threaded: 1, off: 0.102, bond: 0.004 });
    expect(made.ours).toEqual({ centres: 100, flipped: 0, doubles: 20, turned: 0, threaded: 0, off: 0.093, bond: 0.013 });
    expect(made).toMatchObject({ tool: "Backward", molecules: 2, asked: 20, came: 19, tries: 3, forcefield: "a force field" });
    expect(made.url).toMatch(/^https:\/\/github\.com\//);
  });

  it("reaches the checks only when the file is there, and refuses sides that do not cover the same molecules", () => {
    const { sasa, backmap, measured, timing } = small();
    expect(checksOf(sasa, backmap, measured, timing, undefined, file()).backward?.came).toBe(19);
    expect(() => backVersus({ ...file(), barback: file().barback.slice(1) })).toThrow(/Backward on "ibuprofen, sucrose" and Barback on "sucrose"/);
    expect(() => backVersus({ ...file(), molecules: [], barback: [] })).toThrow(/holds no molecule/);
    expect(() => backVersus({ ...file(), runs: { asked: 20, came: 21 } })).toThrow(/21 of 20 runs/);
  });
});
