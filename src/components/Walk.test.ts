import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { perceive } from "../lib/perceive";
import { BackFigure, chemistryWords, ChemistryFigure, closestCall, CutsFigure, drawn, FilesFigure, GroupsFigure, LookupFigure, TypesFigure, WALK } from "./Walk";

// every figure takes at least the theme
const draw = (part: unknown, props = {}) => renderToStaticMarkup(createElement(part as FunctionComponent<Record<string, unknown>>, { dark: false, ...props }));

describe("chemistryWords", () => {
  it("counts hydrogens, aromatic rings and the double bonds outside of them", () => {
    // acetic acid: C, C, O, O
    const acid = perceive({ atoms: [{ el: "C", nH: 3 }, { el: "C", nH: 0 }, { el: "O", nH: 0 }, { el: "O", nH: 1 }], bonds: [[0, 1], [1, 2], [1, 3]] });
    expect(chemistryWords(acid)).toEqual(["4 heavy atoms", "4 hydrogens", "0 aromatic rings", "1 other double bond"]);
  });

  it("gives for aspirin C9H8O4: one aromatic ring and two C=O", () => {
    expect(chemistryWords(WALK.chem)).toEqual(["13 heavy atoms", "8 hydrogens", "1 aromatic ring", "2 other double bonds"]);
  });
});

describe("closestCall", () => {
  it("takes the bead whose best type has the smallest part", () => {
    const bead = (type: string, mean: number) => ({ name: type, type, atoms: [0], votes: [{ type, network: mean, trees: mean, mean }] });
    expect(closestCall([bead("P1", 0.9), bead("C1", 0.4), bead("N1", 0.6)]).type).toBe("C1");
  });
});

describe("drawn", () => {
  it("hands over every bead with its atoms and type", () => {
    const m = drawn(WALK, WALK.cuts[0].beads);
    expect(m.beads.map((b) => b.type)).toEqual(WALK.beads.map((b) => b.type));
    expect(m.flat).toHaveLength(WALK.chem.atoms.length);
  });
});

describe("the figures of the walk", () => {
  it("draw what the file holds", () => {
    expect(draw(ChemistryFigure)).toContain("13 heavy atoms");
    expect(draw(LookupFigure).match(/<circle/g)).toHaveLength(WALK.compared);
    expect(draw(GroupsFigure).match(/<svg/g)).toHaveLength(WALK.someGroups.length);
    expect(draw(CutsFigure).match(/<svg/g)).toHaveLength(WALK.cuts.length);
    expect(draw(CutsFigure)).toContain(`${(100 * WALK.cuts[0].probability).toFixed(0)} %`);
    for (const v of closestCall(WALK.beads).votes) expect(draw(TypesFigure)).toContain(v.type);
    for (const f of WALK.files) expect(draw(FilesFigure)).toContain(f.name);
    expect(draw(BackFigure, { checks: [{ name: "Rings threaded", value: "0" }] })).toContain("Rings threaded");
  });
});
