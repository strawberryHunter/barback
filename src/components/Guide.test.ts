import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LABELS, LEVELS } from "../lib/guide";
import { Guide, startFamily } from "./Guide";

describe("the bead types on a phone", () => {
  it("open with one family, and with every level where there is room", () => {
    expect(startFamily(true)).toBe("P");
    expect(startFamily(false)).toBe("all");
    expect(LEVELS.some((l) => l.family === startFamily(true))).toBe(true);
  });

  it("keep the words of every label in the page, folded behind its name", () => {
    const html = renderToStaticMarkup(createElement(Guide, { counts: {}, dark: false, beads: [] }));
    for (const l of LABELS) expect(html).toContain(`>${l.words}</p>`);
    expect(html.split('aria-expanded="false"').length - 1).toBeGreaterThanOrEqual(LABELS.length + LEVELS.length);
  });
});
