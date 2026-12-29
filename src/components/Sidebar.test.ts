import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Logo, Wordmark } from "./Sidebar";

describe("Logo", () => {
  it("is a glass with three beads, largest first, and says the name", () => {
    const html = renderToStaticMarkup(createElement(Logo, {}));
    expect(html).toContain('aria-label="Barback"');
    const radii = [...html.matchAll(/<circle[^>]* r="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(radii).toEqual([2.2, 1.8, 1.3]);
  });

  it("stays silent when the words around it already say the name", () => {
    const html = renderToStaticMarkup(createElement(Logo, { label: null }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("aria-label");
  });
});

describe("Wordmark", () => {
  it("draws Bar, the glass and Back, and is read out as one word", () => {
    const html = renderToStaticMarkup(createElement(Wordmark, {}));
    expect(html.indexOf(">Bar<")).toBeGreaterThan(-1);
    expect(html.indexOf("<svg")).toBeGreaterThan(html.indexOf(">Bar<"));
    expect(html.indexOf(">Back<")).toBeGreaterThan(html.indexOf("<svg"));
    expect(html.match(/aria-label="Barback"/g)).toHaveLength(1);
  });
});
