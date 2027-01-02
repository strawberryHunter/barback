import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Page } from "./Plate";
import { manyWays, PageLink, Part, PhoneFold, staysHere } from "./ui";

describe("manyWays", () => {
  it("writes a small count as it is and a big one as a power of ten", () => {
    expect(manyWays(0)).toBe("0");
    expect(manyWays(1430)).toBe("1430");
    expect(manyWays(9999.4)).toBe("9999");
    expect(manyWays(22000)).toBe("2.2 × 10⁴");
    expect(manyWays(1.7e6)).toBe("1.7 × 10⁶");
    expect(manyWays(3e12)).toBe("3.0 × 10¹²");
  });

  it("refuses a count that is not one", () => {
    expect(() => manyWays(-1)).toThrow(/cannot be -1/);
    expect(() => manyWays(NaN)).toThrow();
  });
});

describe("PhoneFold", () => {
  it("starts folded on a phone only, with a button that says so and the words in the page", () => {
    const html = renderToStaticMarkup(createElement(PhoneFold, { label: "How it was compared", children: "the long words" }));
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*sm:hidden[^>]*>How it was compared/);
    expect(html).toContain('<div class="max-sm:hidden">the long words</div>');
  });
});

describe("PageLink", () => {
  const press = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("is a real link with an address", () => {
    expect(renderToStaticMarkup(createElement(PageLink, { href: "?view=engine", onGo: () => undefined }, "How it works"))).toBe('<a href="?view=engine">How it works</a>');
  });

  it("keeps a plain press in the page and leaves the others to the browser", () => {
    expect(staysHere(press)).toBe(true);
    for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) expect(staysHere({ ...press, [key]: true })).toBe(false);
    expect(staysHere({ ...press, button: 1 })).toBe(false);
  });
});

describe("Part and Page", () => {
  const part = (fold: boolean) => renderToStaticMarkup(createElement(Part, { id: "limits", title: "Limits", fold, children: "the words" }));

  it("names its section by its heading, and stands open unless a phone should fold it", () => {
    expect(part(false)).toMatch(/<section aria-labelledby="limits"[^]*<h2 id="limits"/);
    expect(part(false)).not.toContain("<button");
    expect(part(true)).toMatch(/<button[^>]*aria-expanded="false"[^>]*sm:hidden[^>]*>Limits/);
    expect(part(true)).toContain('max-sm:hidden">the words</div>');
  });

  it("has one title, with the other pages between it and the page", () => {
    const html = renderToStaticMarkup(createElement(Page, { file: "ENAPH.pdb", title: "Validation", lede: "What came out.", nav: "the tabs", children: "the parts" }));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.indexOf("the tabs")).toBeGreaterThan(html.indexOf("Validation"));
    expect(html.indexOf("the tabs")).toBeLessThan(html.indexOf("the parts"));
  });
});
