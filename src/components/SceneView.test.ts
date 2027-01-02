import { describe, expect, it } from "vitest";
import { stageSpots } from "./SceneView";

type Scene = Parameters<typeof stageSpots>[0];

describe("stageSpots", () => {
  // three beads, nm: one in the middle, one to the right, one above; seen straight from the front
  const scene = { beads: { positions: Float32Array.from([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0]), heavy: Uint8Array.from([4, 2, 2]) } } as unknown as Scene;
  const seen = (width: number, zoom = 1) => stageSpots(scene, { yaw: 0, pitch: 0, zoom }, { width, height: 400 }, { middle: [0, 0, 0], reach: 0.5 });

  it("puts the middle of the molecule in the middle of the stage, x to the right and y up", () => {
    const [middle, right, above] = seen(600);
    expect([middle.x, middle.y]).toEqual([300, 200]);
    // the reach of the molecule is 0.46 of the shorter side, as the renderer draws it
    expect(right.x).toBeCloseTo(300 + 0.46 * 400);
    expect(right.y).toBeCloseTo(200);
    expect(above.y).toBeCloseTo(200 - 0.46 * 400);
  });

  it("grows with the zoom and gives a larger bead a larger radius", () => {
    const [big, small] = seen(600);
    expect(big.r).toBeGreaterThan(small.r);
    expect(seen(600, 2)[1].x - 300).toBeCloseTo(2 * (small.x - 300));
  });
});
