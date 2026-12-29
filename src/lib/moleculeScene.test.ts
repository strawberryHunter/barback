import { describe, expect, it } from "vitest";
import { moleculeToScene } from "./moleculeScene";

const dummyChem = {
  atoms: [{ el: "C" }, { el: "C" }, { el: "O" }],
  bonds: [
    [0, 1],
    [1, 2],
  ] as [number, number][],
  nbr: [[1], [0, 2], [1]],
  ring: [0, 0, 0],
  hyb: [3, 3, 3],
  q: [0, 0, 0],
  order: [1, 1],
};

describe("moleculeToScene", () => {
  it("returns null when 3D coordinates or beads are missing", () => {
    expect(
      moleculeToScene({
        chem: dummyChem as never,
        beads: [{ atoms: [0, 1], shared: [], centreOf: [], type: "SC2" }] as never,
        xyz: [],
      }),
    ).toBeNull();
    expect(
      moleculeToScene({
        chem: dummyChem as never,
        beads: [],
        xyz: [
          [0, 0, 0],
          [1.5, 0, 0],
          [3, 0, 0],
        ],
      }),
    ).toBeNull();
  });

  it("converts Angstrom coordinates to nm and maps bonds and atom owners", () => {
    const scene = moleculeToScene({
      chem: dummyChem as never,
      beads: [
        { atoms: [0, 1], shared: [], centreOf: [], type: "TC2" },
        { atoms: [2], shared: [], centreOf: [], type: "SP1" },
      ] as never,
      xyz: [
        [0, 0, 0],
        [2, 0, 0],
        [4, 0, 0],
      ],
    });
    expect(scene).not.toBeNull();
    expect(scene!.beads.positions.length).toBe(6);
    expect(scene!.atoms!.positions.length).toBe(9);
    // Bead 0 is at mean(0, 0.2) = 0.1 nm; Bead 1 is at 0.4 nm -> gap = 0.3 nm
    expect(scene!.beads.positions[3] - scene!.beads.positions[0]).toBeCloseTo(0.3, 5);
    expect([...scene!.atoms!.bead]).toEqual([0, 0, 1]);
    expect([...scene!.beads.bonds]).toEqual([0, 1]);
    expect([...scene!.atoms!.bonds]).toEqual([0, 1, 1, 2]);
  });

  it("places virtual sites without atoms at the mean of their centreOf beads", () => {
    const scene = moleculeToScene({
      chem: dummyChem as never,
      beads: [
        { atoms: [0], shared: [], centreOf: [], type: "TC5" },
        { atoms: [2], shared: [], centreOf: [], type: "TC5" },
        { atoms: [], shared: [], centreOf: [0, 1], type: "TC4" },
      ] as never,
      xyz: [
        [0, 0, 0],
        [2, 0, 0],
        [4, 0, 0],
      ],
    });
    expect(scene).not.toBeNull();
    const mid = (scene!.beads.positions[0] + scene!.beads.positions[3]) / 2;
    expect(scene!.beads.positions[6]).toBeCloseTo(mid, 5);
  });
});
