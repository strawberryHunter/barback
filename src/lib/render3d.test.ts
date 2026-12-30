import { describe, expect, it } from "vitest";
import { familyColour } from "./colours";
import { fitZoom, hexToRgb, projectParams, studioBeadColor, studioElementColor } from "./render3d";
import { elementColour, waterColour } from "./scene3d";

describe("hexToRgb", () => {
  it("converts valid #rrggbb hex strings to normalized floats", () => {
    expect(hexToRgb("#000000")).toEqual([0, 0, 0]);
    expect(hexToRgb("#ffffff")).toEqual([1, 1, 1]);
    const [r, g, b] = hexToRgb("#336699");
    expect(r).toBeCloseTo(0x33 / 255, 6);
    expect(g).toBeCloseTo(0x66 / 255, 6);
    expect(b).toBeCloseTo(0x99 / 255, 6);
  });

  it("rejects malformed colors", () => {
    expect(() => hexToRgb("red")).toThrow(/#rrggbb/);
    expect(() => hexToRgb("#fff")).toThrow(/#rrggbb/);
  });
});

describe("studioElementColor", () => {
  it("returns distinct light and dark CPK colors for common biomolecule elements", () => {
    for (const el of [1, 6, 7, 8, 9, 15, 16, 17, 35, 53]) {
      expect(studioElementColor(el, false)).toMatch(/^#[0-9a-f]{6}$/i);
      expect(studioElementColor(el, true)).toMatch(/^#[0-9a-f]{6}$/i);
      expect(studioElementColor(el, false)).not.toBe(studioElementColor(el, true));
    }
  });

  it("falls back to scene3d elementColour for unlisted elements", () => {
    expect(studioElementColor(12, false)).toBe(elementColour(12, false));
    expect(studioElementColor(99, true)).toBe(elementColour(99, true));
  });
});

describe("studioBeadColor", () => {
  it("uses Martini 3 familyColour when bead type is provided", () => {
    expect(studioBeadColor("Q5n", 8, false, false, "#475569", false)).toBe(familyColour("Q5n").fill);
    expect(studioBeadColor("TP1d", 7, false, false, "#475569", true)).toBe(familyColour("TP1d").fillDark);
    expect(studioBeadColor("SC2", 6, false, false, "#475569", false)).toBe(familyColour("SC2").fill);
  });

  it("falls back to water, lost, carbon, or element color when type is absent", () => {
    expect(studioBeadColor(undefined, 8, true, false, "#475569", false)).toBe(waterColour(false));
    expect(studioBeadColor("Q5n", 8, false, true, "#475569", false)).toBe("#b98a50");
    expect(studioBeadColor(undefined, 6, false, false, "#123456", false)).toBe("#123456");
    expect(studioBeadColor(undefined, 8, false, false, "#123456", false)).toBe(elementColour(8, false));
  });
});

describe("projectParams", () => {
  it("matches SceneView camera projection ratios", () => {
    const p = projectParams(800, 600, 1.5, 1.2);
    expect(p.eye).toBeCloseTo(9.0, 6);
    expect(p.unit).toBeCloseTo((0.46 * 600 * 1.2) / 1.5, 6);
    expect(p.fx).toBeCloseTo((2 * p.eye * p.unit) / 800, 6);
    expect(p.fy).toBeCloseTo((2 * p.eye * p.unit) / 600, 6);
    expect(p.near).toBeGreaterThan(0);
    expect(p.far).toBeGreaterThan(p.eye);
  });
});

describe("fitZoom", () => {
  it("keeps the zoom that is wanted on a wide stage", () => {
    expect(fitZoom(1.32, 680, 400)).toBe(1.32);
    expect(fitZoom(1, 720, 420)).toBe(1);
  });

  it("draws back on a stage that is taller than wide, so that the reach of the system stays inside its width", () => {
    const zoom = fitZoom(1.32, 350, 380);
    expect(zoom).toBeLessThan(1);
    const { unit } = projectParams(350, 380, 1.5, zoom);
    expect(unit * 1.5).toBeLessThanOrEqual(350 / 2);
  });

  it("gives a number for a stage without a size yet", () => {
    expect(Number.isFinite(fitZoom(1.32, 0, 0))).toBe(true);
  });
});
