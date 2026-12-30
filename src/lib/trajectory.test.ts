import { describe, expect, it } from "vitest";
import { makeWhole, readFrames } from "./trajectory";

const atom = (n: number, x: number, y: number, z: number) => `ATOM  ${`${n}`.padStart(5)}  C   MOL A   1    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}  1.00  0.00           C`;
const groAtom = (n: number, x: number, y: number, z: number) => `    1MOL      C${`${n}`.padStart(5)}${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}`;

describe("readFrames", () => {
  it("reads every model of a PDB file, with the box of each", () => {
    const text = ["CRYST1   30.000   40.000   50.000  90.00  90.00  90.00 P 1           1", "MODEL        1", atom(1, 1, 2, 3), atom(2, 4, 5, 6), "ENDMDL", "MODEL        2", atom(1, 1.5, 2, 3), atom(2, -4, 5, 6), "ENDMDL", "END"].join("\n");
    const frames = readFrames(text, "traj.pdb");
    expect(frames.atoms).toBe(2);
    expect(frames.xyz).toEqual([[[1, 2, 3], [4, 5, 6]], [[1.5, 2, 3], [-4, 5, 6]]]);
    expect(frames.box).toEqual([[30, 40, 50], [30, 40, 50]]);
  });

  it("reads every frame of a .gro file and gives Angstrom, also where two numbers touch", () => {
    const text = ["t= 0", "    2", groAtom(1, 0.1, 0.2, 0.3), groAtom(2, -10.123, -11.5, 0.6), "   3.00000   4.00000   5.00000", "t= 1", "    2", groAtom(1, 0.15, 0.2, 0.3), groAtom(2, 0.4, 0.5, 0.6), "   3.00000   4.00000   5.00000", ""].join("\n");
    const frames = readFrames(text, "traj.gro");
    expect(frames.xyz).toHaveLength(2);
    expect(frames.xyz[0][1][0]).toBeCloseTo(-101.23, 6);
    expect(frames.xyz[0][1][1]).toBeCloseTo(-115, 6);
    expect(frames.xyz[1][0][0]).toBeCloseTo(1.5, 6);
    expect(frames.box[0]).toEqual([30, 40, 50]);
  });

  it("takes a PDB box of 1 x 1 x 1 as no box", () => {
    const text = ["CRYST1    1.000    1.000    1.000  90.00  90.00  90.00 P 1           1", atom(1, 1, 2, 3), "END"].join("\n");
    expect(readFrames(text, "one.pdb").box).toEqual([null]);
  });

  it("reads triclinic PDB CRYST1 (hexagonal 120 deg) and 9-number .gro boxes", () => {
    const pdb = readFrames(["CRYST1   40.000   40.000   60.000  90.00  90.00 120.00 P 1           1", atom(1, 1, 2, 3)].join("\n"), "hex.pdb");
    expect(pdb.box[0]).toHaveLength(9);
    expect(pdb.box[0]![0]).toBeCloseTo(40, 6);
    expect(pdb.box[0]![1]).toBeCloseTo(40 * Math.sin((120 * Math.PI) / 180), 6);
    expect(pdb.box[0]![5]).toBeCloseTo(-20, 6);

    const gro = readFrames(["t", "    1", groAtom(1, 0.1, 0.2, 0.3), "   3.0 4.0 5.0 0.0 0.0 1.0 0.0 0.0 0.0"].join("\n"), "skew.gro");
    expect(gro.box[0]).toEqual([30, 40, 50, 0, 0, 10, 0, 0, 0]);
  });

  it("says what is wrong: frames of different size, an invalid triclinic box, a file that is neither", () => {
    expect(() => readFrames(["MODEL 1", atom(1, 1, 2, 3), "ENDMDL", "MODEL 2", atom(1, 1, 2, 3), atom(2, 1, 2, 3), "ENDMDL"].join("\n"), "t.pdb")).toThrow(/frame 2 .* has 2 atoms, the first one 1/);
    expect(() => readFrames(["CRYST1   30.000   40.000   50.000  90.00  90.00 180.00 P 1           1", atom(1, 1, 2, 3)].join("\n"), "t.pdb")).toThrow(/invalid triclinic/i);
    expect(() => readFrames("x,y,z\n1,2,3\n", "t.csv")).toThrow(/not read as a trajectory/);
    expect(() => readFrames("REMARK nothing\n", "t.pdb")).toThrow(/no frame/);
  });
});

describe("makeWhole", () => {
  it("moves an atom the box cut off back to the atom it is bonded to", () => {
    // a chain of three along x in a box of 10: the third atom was wrapped from 10.5 to 0.5
    const whole = makeWhole([[8, 1, 1], [9.5, 1, 1], [0.5, 1, 1]], [[0, 1], [1, 2]], [10, 10, 10]);
    expect(whole[2][0]).toBeCloseTo(10.5, 9);
    expect(whole[0]).toEqual([8, 1, 1]);
  });

  it("rejoins bonded atoms across a skewed triclinic face", () => {
    // Hexagonal cell a=(40,0,0), b=(-20,34.641,0), c=(0,0,60): atom 1 wrapped by -b
    const hex = [40, 40 * Math.sin((120 * Math.PI) / 180), 60, 0, 0, -20, 0, 0, 0] as const;
    const atom0: [number, number, number] = [-18, 33.5, 10];
    const trueAtom1: [number, number, number] = [-19.2, 34.8, 10];
    const wrappedAtom1: [number, number, number] = [trueAtom1[0] - hex[5], trueAtom1[1] - hex[1], trueAtom1[2]];
    const whole = makeWhole([atom0, wrappedAtom1], [[0, 1]], hex);
    expect(Math.hypot(whole[1][0] - trueAtom1[0], whole[1][1] - trueAtom1[1], whole[1][2] - trueAtom1[2])).toBeLessThan(1e-9);
  });

  it("leaves a molecule that is whole as it is", () => {
    const xyz: [number, number, number][] = [[1, 1, 1], [2.4, 1, 1], [3, 2, 1]];
    expect(makeWhole(xyz, [[0, 1], [1, 2]], [30, 30, 30])).toEqual(xyz);
  });
});
