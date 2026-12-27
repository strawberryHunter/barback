import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze } from "./analyze";
import { draw, duration, ease, film, FPS, sceneAt, scenes, window_, type Ctx } from "./film";

/** A context that draws nothing and writes down what it was asked to draw. */
function recorder() {
  const calls: { op: string; args: unknown[] }[] = [];
  const state: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "butt", lineJoin: "miter", globalAlpha: 1, font: "", textAlign: "left", textBaseline: "alphabetic" };
  const note =
    (op: string) =>
    (...args: unknown[]) => {
      calls.push({ op, args: [...args, state.globalAlpha] });
    };
  const ctx = new Proxy(state, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "measureText") return (s: string) => ({ width: s.length * 8 });
      return note(key);
    },
    set(target, key: string, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as Ctx;
  const text = () => calls.filter((c) => c.op === "fillText" && (c.args[3] as number) > 0.05).map((c) => String(c.args[0]));
  return { ctx, calls, text };
}

const example = () => analyze(readFileSync("public/example/ENAPH.pdb", "utf8"), "ENAPH.pdb", { points: 240 });

describe("film", () => {
  it("eases between two moments and refuses a backwards window", () => {
    expect(ease(0, 1, 2)).toBe(0);
    expect(ease(1.5, 1, 2)).toBeCloseTo(0.5, 6);
    expect(ease(9, 1, 2)).toBe(1);
    expect(() => ease(1, 2, 2)).toThrow(/from < to/);
    expect(window_(0.5, 0, 4)).toBeGreaterThan(0.5);
    expect(window_(4.1, 0, 4)).toBe(0);
  });

  it("lasts between 22 and 30 seconds whatever the molecule", () => {
    for (const beads of [1, 2, 6, 13, 30, 120]) {
      const total = duration(beads);
      expect(total).toBeGreaterThanOrEqual(22);
      expect(total).toBeLessThanOrEqual(30);
      const list = scenes(beads);
      expect(list.map((s) => s.name)).toEqual(["title", "atoms", "beads", "model", "numbers", "end"]);
      for (const s of list) expect(s.to).toBeGreaterThan(s.from);
      for (let i = 1; i < list.length; i++) expect(list[i].from).toBe(list[i - 1].to);
    }
  });

  it("puts every atom and every bead somewhere on the screen", () => {
    const f = film(example());
    expect(f.points).toHaveLength(f.molecule.chem.atoms.length);
    expect(f.centres).toHaveLength(f.molecule.beads.length);
    for (const [x, y] of [...f.points, ...f.centres]) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1280);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(720);
    }
    expect(f.frames).toBe(Math.round(f.duration * FPS));
    expect(f.zoom).toBeGreaterThan(0.05); // the picture steps back for the beads, it does not vanish
    expect(f.zoom).toBeLessThanOrEqual(1);
    expect(sceneAt(f, 0).name).toBe("title");
    expect(sceneAt(f, f.duration - 0.01).name).toBe("end");
    expect(sceneAt(f, f.duration + 5).name).toBe("end");
  });

  it("says which molecule it cannot film", () => {
    expect(() => film(example(), 3)).toThrow(/no molecule 3/);
  });

  it("draws every frame without an empty one", () => {
    const f = film(example());
    for (let i = 0; i < f.frames; i++) {
      const { ctx, calls } = recorder();
      draw(ctx, f, i / FPS);
      expect(calls.length, `frame ${i} at ${(i / FPS).toFixed(2)} s`).toBeGreaterThan(1);
      expect(calls.filter((c) => (c.args[c.args.length - 1] as number) > 0.02).length, `frame ${i} draws nothing visible`).toBeGreaterThan(1);
    }
  });

  it("shows the name, the beads and the numbers as the film goes on", () => {
    const f = film(example());
    const spoken = new Set<string>();
    for (let i = 0; i < f.frames; i += 3) {
      const r = recorder();
      draw(r.ctx, f, i / FPS);
      for (const s of r.text()) spoken.add(s);
    }
    const all = [...spoken].join(" | ");
    expect(all).toContain(f.molecule.name);
    expect(all).toContain(f.molecule.formula);
    for (const bead of f.molecule.beads) expect(all).toContain(bead.type);
    expect(all).toContain("0.191 nm probe");
    expect(all).toContain(`${f.molecule.sasaAA!.toFixed(2)} nm²`);
    expect(all).toContain("This model is published"); // ENAPH has one
  });

  it("films a molecule worked out here too, with the evidence in the captions", () => {
    const analysis = analyze(readFileSync("src/lib/__fixtures__/ibuprofen.pdb", "utf8"), "ibuprofen.pdb", { points: 240 });
    const f = film(analysis);
    expect(f.molecule.origin).toBe("predicted");
    const spoken = new Set<string>();
    for (let i = 0; i < f.frames; i += 3) {
      const r = recorder();
      draw(r.ctx, f, i / FPS);
      for (const s of r.text()) spoken.add(s);
    }
    const all = [...spoken].join(" | ");
    expect(all).toContain("Ready to run in Martini 3");
    expect(all).toMatch(/alike/); // "like p-cymene - 98% alike"
    expect(all).toMatch(/R takes 4 heavy atoms/);
  });

  it("lays the paper under every atom letter before it writes any of them", () => {
    const analysis = analyze(readFileSync("src/lib/__fixtures__/ibuprofen.pdb", "utf8"), "ibuprofen.pdb", { points: 240 });
    const f = film(analysis);
    const elements = new Set(["O", "H", "N", "S", "P"]);
    let checked = 0;
    for (let i = 0; i < f.frames; i += 3) {
      const r = recorder();
      draw(r.ctx, f, i / FPS);
      // the atom letters, and the white discs that clear the bond behind them
      const letters = r.calls.map((c, k) => (c.op === "fillText" && elements.has(String(c.args[0])) ? k : -1)).filter((k) => k >= 0);
      if (letters.length < 2) continue;
      const paper = r.calls.map((c, k) => (c.op === "arc" && k < letters[letters.length - 1] ? k : -1)).filter((k) => k >= 0);
      // a disc painted after a letter would cut into it: an O beside an H came out looking like a C
      expect(Math.max(...paper), `frame ${i}`).toBeLessThan(letters[0]);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20); // the letters are on the screen for most of the film
  });
});
