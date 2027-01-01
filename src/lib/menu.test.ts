import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze } from "./analyze";
import { createEngine } from "./automap";
import { library } from "./library";
import { EXAMPLES, pour } from "./menu";

describe("the example molecules", () => {
  const engine = createEngine(library());
  it.each(EXAMPLES.map((e) => [e.name, e] as const))("says what %s really comes to", (_, example) => {
    const [molecule] = analyze(readFileSync(`public/example/${example.file}`, "utf8"), example.file, { engine, points: 100 }).molecules;
    expect(molecule.chem.atoms).toHaveLength(example.atoms);
    expect(molecule.beads).toHaveLength(example.beads);
  });
});

describe("pour", () => {
  it("starts with the atoms, stands as beads in the middle and ends where it is told to rest", () => {
    expect(pour(0, 0.7)).toBe(1);
    expect(pour(0.47, 0.7)).toBe(0);
    expect(pour(1, 0.7)).toBeCloseTo(0.7);
    expect(pour(-1, 0.7)).toBe(1);
    expect(pour(2, 0.7)).toBeCloseTo(0.7);
  });

  it("goes down to the beads and up again without a jump", () => {
    const steps = Array.from({ length: 201 }, (_, i) => pour(i / 200, 0.7));
    for (let i = 1; i < steps.length; i++) expect(Math.abs(steps[i] - steps[i - 1])).toBeLessThan(0.03);
  });
});
