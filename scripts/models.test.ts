/**
 * The files that keep trained models: the checkpoint of the type network (scripts/train_types.py) and the models of
 * the comparison (scripts/compare_models.py). They need a Python with torch, or with scikit-learn; set
 * BARBACK_PYTHON to one. Where there is none the test is skipped by name, never quietly passed.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PYTHON } from "../src/lib/testing/reader";

const HERE = fileURLToPath(new URL(".", import.meta.url));

function has(module: string): boolean {
  try {
    execFileSync(PYTHON, ["-c", `import ${module}`], { stdio: "ignore" });
    return true;
  } catch {
    // that Python lacks the package: the caller skips the test by name
    return false;
  }
}

function python(code: string, folder: string): unknown {
  return JSON.parse(execFileSync(PYTHON, ["-c", code, HERE, folder], { encoding: "utf8" }));
}

describe("the checkpoint of the type network", () => {
  it.skipIf(!has("torch"))("gives back the same weights, the same types and the same answers", () => {
    const folder = mkdtempSync(join(tmpdir(), "barback-checkpoint-"));
    try {
      const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import torch
import train_types as t
data = {"atomFeatures": ["C", "N", "O", "ring"], "bondKinds": ["single", "double"], "extra": ["heavy atoms", "plus", "minus", "ring"]}
beads = [{"molecule": 0, "type": "C1", "atoms": [[0], [0]], "weight": [1, 1], "bonds": [[0, 1, [0]]], "extra": [2, 0, 0, 0]},
         {"molecule": 1, "type": "SP2", "atoms": [[0], [2], [1, 3]], "weight": [1, 1, 0], "bonds": [[0, 1, [0]], [1, 2, [1]]], "extra": [2, 0, 0, 1]}]
types = t.Types({b["type"] for b in beads})
torch.manual_seed(3)
net = t.Networks(len(data["atomFeatures"]), len(data["bondKinds"]), len(data["extra"]), types).eval()
before = t.answers(net, beads, data, types)
size = t.checkpoint(sys.argv[2] + "/net.pt", net, data, types, beads)
again, types2, kept = t.restore(sys.argv[2] + "/net.pt")
after = t.answers(again, beads, data, types2)
print(json.dumps({"kB": size, "types": types2.names, "trained": kept["trained"], "settings": sorted(kept["settings"]),
                  "same weights": all(bool(torch.equal(net.p[k], again.p[k])) for k in net.p), "difference": float(abs(before - after).max()), "sum": float(after.sum())}))
`;
      const out = python(code, folder) as { kB: number; types: string[]; trained: { beads: number; molecules: number }; settings: string[]; "same weights": boolean; difference: number; sum: number };
      expect(out.types).toEqual(["C1", "SP2"]);
      expect(out.trained).toEqual({ beads: 2, molecules: 2 });
      expect(out.settings).toEqual(["batch", "decay", "dropout", "epochs", "hidden", "layers", "networks", "rate", "smoothing"]);
      expect(out["same weights"]).toBe(true);
      expect(out.difference).toBe(0);
      expect(out.sum).toBeCloseTo(2, 5); // two beads, each with shares over the types that add up to one
      expect(out.kB).toBeGreaterThan(10);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it.skipIf(!has("torch"))("refuses a checkpoint of networks of another size", () => {
    const folder = mkdtempSync(join(tmpdir(), "barback-checkpoint-"));
    try {
      const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import torch
import train_types as t
torch.save({"weights": {}, "settings": {"hidden": 7, "layers": 1, "networks": 1}, "types": ["C1"], "atomFeatures": ["C"], "bondKinds": ["single"], "extra": 4, "trained": {"beads": 1, "molecules": 1}}, sys.argv[2] + "/odd.pt")
try:
    t.restore(sys.argv[2] + "/odd.pt")
    print(json.dumps("read"))
except ValueError as e:
    print(json.dumps(str(e)))
`;
      expect(python(code, folder)).toMatch(/holds 1 networks of 1 layers of 7, this script builds 3 of 4 of 48/);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe("the kept models of the comparison", () => {
  it.skipIf(!has("sklearn"))("are written by a whole run of the comparison, after its table", () => {
    const folder = mkdtempSync(join(tmpdir(), "barback-run-"));
    try {
      // six molecules of two beads in three folds: carbon beads of type C1 and oxygen beads of type P2
      const bead = (molecule: number, oxygen: boolean) => ({ molecule, type: oxygen ? "P2" : "C1", same: oxygen ? "o" : "c", atoms: oxygen ? [[1], [0, 3]] : [[0], [0], [1, 3]], weight: oxygen ? [1, 0] : [1, 1, 0], bonds: oxygen ? [[0, 1, [0]]] : [[0, 1, [0]], [1, 2, [0]]], extra: [oxygen ? 1 : 2, 0, 0, 0] });
      const data = {
        atomFeatures: ["C", "O", "ring", "1 bonds away", "2 bonds away", "3 bonds away"],
        molecules: Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, random: i % 3, similar: Math.floor(i / 2), tested: true })),
        beads: Array.from({ length: 6 }, (_, i) => [bead(i, false), bead(i, true)]).flat(),
        external: [bead(0, true), { ...bead(0, false), type: "SX4e" }],
      };
      writeFileSync(join(folder, "beads.json"), JSON.stringify(data));
      const out = execFileSync(PYTHON, [join(HERE, "compare_models.py"), join(folder, "beads.json"), "--out", join(folder, "table.json"), "--only", "nearest published bead", "--save", join(folder, "models")], { encoding: "utf8", cwd: join(HERE, "..") });
      expect(out).toMatch(/kept: .*nearest-published-bead\.joblib/);
      const table = JSON.parse(readFileSync(join(folder, "table.json"), "utf8"));
      expect(table.folds.random["nearest published bead"]["same type, %"]).toBe(100);
      expect(table.folds.similar["nearest published bead"]["same type, %"]).toBe(100);
      // of the two beads of the other set, one is of a type that the library does not hold: it counts as wrong
      expect(table.folds.external["nearest published bead"]["same type, %"]).toBe(50);
      expect(table["external beads"]).toEqual({ asked: 2, "of a type that the library does not hold, counted as wrong": 1 });
      expect(existsSync(join(folder, "models", "nearest-published-bead.joblib"))).toBe(true);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });


  it.skipIf(!has("sklearn"))("answer the same after being written and read, and only among the types the charge allows", () => {
    const folder = mkdtempSync(join(tmpdir(), "barback-models-"));
    try {
      const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import numpy as np
import compare_models as c
rng = np.random.default_rng(0)
x = np.vstack([rng.normal(0, 0.1, (20, 5)) + [1, 0, 0, 0, 0], rng.normal(0, 0.1, (20, 5)) + [0, 1, 0, 0, 0], rng.normal(0, 0.1, (20, 5)) + [0, 0, 1, 0, 0]])
y = np.repeat([0, 1, 2], 20)
scale, model = c.fitted("nearest published bead", x, y, np.ones(60))
free = np.ones((3, 3), dtype=bool)
asked = np.array([[1.0, 0, 0, 0, 0], [0, 1.0, 0, 0, 0], [0, 0, 1.0, 0, 0]])
first = c.given_by(scale, model, asked, free)
barred = free.copy(); barred[0, 0] = False  # the first bead may not be of type 0
second = c.given_by(scale, model, asked, barred)
path = c.write_model(sys.argv[2], "nearest published bead", scale, model, [0, 1, 2, 3, 4], ["C1", "P2", "Q5"], {"beads": 60, "molecules": 3})
file = c.read_model(path)
third = c.given_by(file["scale"], file["model"], asked, free)
whole = c.answers("nearest published bead", x, y, np.ones(60), asked, free)
file["scikit-learn"] = "0.0"
import joblib; joblib.dump(file, sys.argv[2] + "/old.joblib")
try:
    c.read_model(sys.argv[2] + "/old.joblib"); refused = "read"
except ValueError as e:
    refused = str(e)
print(json.dumps({"first": first.tolist(), "second": second.tolist(), "third": third.tolist(), "whole": whole.tolist(), "name": path.name, "types": file["types"], "columns": file["columns"].tolist(), "trained": file["trained"], "refused": refused}))
`;
      const out = python(code, folder) as { first: number[]; second: number[]; third: number[]; whole: number[]; name: string; types: string[]; columns: number[]; trained: unknown; refused: string };
      expect(out.first).toEqual([0, 1, 2]);
      expect(out.second[0]).not.toBe(0);
      expect(out.second.slice(1)).toEqual([1, 2]);
      expect(out.third).toEqual(out.first);
      expect(out.whole).toEqual(out.first);
      expect(out.name).toBe("nearest-published-bead.joblib");
      expect(out.types).toEqual(["C1", "P2", "Q5"]);
      expect(out.columns).toEqual([0, 1, 2, 3, 4]);
      expect(out.trained).toEqual({ beads: 60, molecules: 3 });
      expect(out.refused).toMatch(/was written by scikit-learn 0\.0, this is /);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});
