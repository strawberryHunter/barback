import { describe, expect, it } from "vitest";
import { broadside, nicheView } from "./niche";

const stage = { width: 608, height: 358, pitch: 0.22, wanted: 1.32, pad: 0.14 };
const r = () => 0.2;

describe("broadside", () => {
  it("turns a rod that points at the viewer until it lies across the stage", () => {
    expect(broadside(Float32Array.of(0, 0, -1, 0, 0, 1), [0, 0, 0])).toBeCloseTo(Math.PI / 2, 6);
  });

  it("leaves a rod alone that lies across already", () => {
    expect(broadside(Float32Array.of(-1, 0, 0, 1, 0, 0), [0, 0, 0])).toBe(0);
  });
});

describe("nicheView", () => {
  it("draws back from a round molecule, which would reach over the top of the stage", () => {
    const ring = new Float32Array(24);
    for (let i = 0; i < 8; i++) {
      ring[3 * i] = 0.35 * Math.cos((i * Math.PI) / 4);
      ring[3 * i + 1] = 0.35 * Math.sin((i * Math.PI) / 4);
    }
    const { zoom } = nicheView(ring, r, stage);
    expect(zoom).toBeLessThan(1.1);
    // px: the highest ball, 0.35 nm up and 0.2 nm thick, stays under the top of the stage
    expect(((0.55 * 0.46 * 358) / (0.35 + 0.14)) * zoom).toBeLessThan(358 / 2);
  });

  it("draws back further on a narrow stage", () => {
    const rod = Float32Array.of(-1, 0, 0, 0, 0, 0, 1, 0, 0);
    expect(nicheView(rod, r, { ...stage, width: 330 }).zoom).toBeLessThan(nicheView(rod, r, stage).zoom);
  });

  it("never asks for more than what is wanted, and gives a number for a stage without a size", () => {
    expect(nicheView(Float32Array.of(0, 0, 0), () => 0.01, stage).zoom).toBe(1.32);
    expect(Number.isFinite(nicheView(Float32Array.of(0, 0, 0), r, { ...stage, width: 0, height: 0 }).zoom)).toBe(true);
  });
});
