import { describe, expect, it } from "vitest";
import { FAMILY, familyColour } from "./colours";
import { library } from "./library";

/** Contrast of two colours as the WCAG defines it: 1 for the same, 21 for black on white. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe("familyColour", () => {
  it("has a colour for every type of the published models", () => {
    for (const m of library()) for (const b of m.beads) expect(familyColour(b.type).fill, b.type).toMatch(/^#[0-9a-f]{6}$/);
    expect(familyColour("SN4a")).toBe(FAMILY.N);
    expect(familyColour("D")).toBe(FAMILY.D);
  });

  it("refuses water, which is never drawn", () => {
    expect(() => familyColour("W")).toThrow(/family W/);
  });

  it("has a fill for both grounds that is not the ground", () => {
    for (const [family, colour] of Object.entries(FAMILY)) {
      expect(colour.fill, family).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrast(colour.fillDark, "#161915"), family).toBeGreaterThan(3);
      expect(contrast(colour.fill, "#ffffff"), family).toBeGreaterThan(1.9);
    }
  });

  it("keeps the names readable on a light and on a dark ground", () => {
    for (const [family, colour] of Object.entries(FAMILY)) {
      expect(contrast(colour.text, "#ffffff"), family).toBeGreaterThan(4.5);
      expect(contrast(colour.text, "#eaeee7"), family).toBeGreaterThan(4.5);
      expect(contrast(colour.textDark, "#161915"), family).toBeGreaterThan(4.5);
      expect(contrast(colour.textDark, "#292f27"), family).toBeGreaterThan(4.5);
    }
  });
});
