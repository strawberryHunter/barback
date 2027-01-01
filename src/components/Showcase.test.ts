import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Landing } from "./Landing";
import { Showcase } from "./Showcase";
import { WALK } from "./Walk";

const none = () => undefined;

describe("Showcase", () => {
  const html = renderToStaticMarkup(createElement(Showcase, { dark: false, onExample: none, onBack: none }));

  it("shows the files and the topology that the engine wrote", () => {
    for (const f of WALK.files) expect(html).toContain(f.name);
    for (const b of WALK.beads) expect(html).toMatch(new RegExp(`\\d+\\s+${b.type}\\s+1`));
  });
});

describe("the first screen", () => {
  const html = renderToStaticMarkup(createElement(Landing, { onOpenFiles: none, onExample: none, onLookup: none, seed: null, onBack: none, onModels: none, onBrowse: none, modelCount: 387, busy: false, isHeld: false, error: "a.pdb was not opened: no atoms.", dark: false }));

  it("says what went wrong before the name box, and where a name is sent", () => {
    expect(html.indexOf("a.pdb was not opened")).toBeGreaterThan(html.indexOf("Choose a file"));
    expect(html.indexOf("a.pdb was not opened")).toBeLessThan(html.indexOf("Name or SMILES"));
    expect(html).toContain("sent to PubChem");
  });

  it("compares the tools before it shows what comes out", () => {
    expect(html.indexOf("How it compares")).toBeLessThan(html.indexOf("What you get"));
    expect(html.indexOf("What you get")).toBeLessThan(html.indexOf("Does it run?"));
  });
});
