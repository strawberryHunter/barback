/**
 * The files that keep trained models: the checkpoint of the type network (scripts/train_types.py) and the models of
 * the comparison (scripts/compare_models.py); the trees that name bead types (scripts/train_trees.py); pieces of
 * scripts/build_library.py; the sums over mappings and the three-way split of scripts/train_mapnet.py. They need a Python with torch, with scikit-learn, or with RDKit; set
 * BARBACK_PYTHON to one. Where there is none the test is skipped by name, never quietly passed.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { library } from "../src/lib/library";
import { PYTHON } from "../src/lib/testing/reader";
import type { BeadGraph } from "../src/lib/typenet";
import { beadCounts, readTypeTrees, treeTypes, type TypeTreesFile } from "../src/lib/typetrees";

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

describe("the training of the mapping network", () => {
  it.skipIf(!has("torch"))("sums over all covers as counting them one by one does, keeps groups together and counts test molecules once", () => {
    const folder = mkdtempSync(join(tmpdir(), "barback-mapnet-"));
    try {
      const code = `
import json, math, sys
sys.path.insert(0, sys.argv[1])
import numpy as np, torch
import train_mapnet as t
# three atoms in a row; the covers are 0|1|2, 01|2, 0|12 and 012, and the last edge of 0|12 lays two tiles at once
cells = [[0], [1], [2], [0, 1], [1, 2], [0, 1, 2]]
edges = [(0, 1, 0, -1), (0, 2, 3, -1), (0, 3, 0, 4), (0, 3, 5, -1), (1, 2, 1, -1), (2, 3, 2, -1)]  # in the order of the states, as export_mappings.ts writes them
made = {"id": "b", "cluster": -1, "random": -1, "similar": -1, "trainable": False, "at": -1, "made": {"how": "aza", "parents": [0], "hold": [3]}}
m = t.Molecule({"id": "a", "cluster": 0, "random": 0, "similar": 0, "trainable": True, "at": 0, "atoms": [[0], [1], [0]], "bonds": [[0, 1, 0], [1, 2, 0]],
                "tiles": [{"own": c, "shared": [], "around": []} for c in cells], "features": [[] for _ in cells], "small": [False] * 6, "keys": [[i] * 4 for i in range(6)],
                "others": [[], [], [], []], "used": [0, 0, 1, 1, 0, 0], "published": [3, 2],
                "covers": {"states": 4, **dict(zip(("from", "to", "tile", "second"), map(list, zip(*edges))))}}, 2, 1, 3)
# the same molecule as one that was made, which keeps the bead 01 of its parent: only the cover 01|2 keeps it
from_made = dict(json.loads(json.dumps({k: v for k, v in vars(m).items() if k in ()})), **made)
second = t.Molecule({**{k: v for k, v in zip(("atoms", "bonds", "tiles", "features", "small", "keys", "others", "used", "published"),
                                             ([[0], [1], [0]], [[0, 1, 0], [1, 2, 0]], [{"own": c, "shared": [], "around": []} for c in cells], [[] for _ in cells], [False] * 6,
                                              [[i] * 4 for i in range(6)], [[], [], [], []], [0] * 6, []))},
                     "covers": {"states": 4, **dict(zip(("from", "to", "tile", "second"), map(list, zip(*edges))))}, **from_made}, 2, 1, 3)
score = [0.3, -1.2, 0.8, 1.1, -0.4, 0.9]
covers = [(0, 1, 2), (3, 2), (0, 4), (5,)]
weigh = [math.exp(sum(score[k] for k in c)) for c in covers]
batch = t.Batch([m, m], [(m.features, np.ones(6, dtype=bool))] * 2)
whole, p = batch.probabilities(torch.tensor(score * 2))
groups = [0] * 5 + [1, 2, 3, 3, 4, 5]
part = t.split(groups, 1, 3)
for kind in ("random", "similar"):
    for k in range(5):
        places = {"weights alone": {f"m{k}": 1, f"n{k}": 0}, "chosen": {f"m{k}": 0, f"n{k}": None if k == 0 else 2}}
        open(f"{sys.argv[2]}/{kind}-{k}.json", "w").write(json.dumps({"training and validation": 8, "chosen": "all alike", "choices": {"all alike": {"validation, % by cluster": 60}}, "test": places}))
kept = t.Batch([second], [(second.features, np.ones(6, dtype=bool))])
surprise = float(t.Wish.apply(torch.tensor(score, dtype=torch.float32), kept, torch.ones(1, dtype=torch.float64), kept.held()))
print(json.dumps({"allowed": second.allow.tolist(), "surprise": surprise, "surpriseByHand": math.log(sum(weigh)) - math.log(weigh[1]),
                  "whole": whole.tolist(), "byHand": math.log(sum(weigh)), "p": p.tolist(), "pByHand": [sum(w for w, c in zip(weigh, covers) if k in c) / sum(weigh) for k in range(6)],
                  "place": t.place(m, np.array(score)), "together": all(len({q for g, q in zip(groups, part) if g == h}) == 1 for h in groups), "sizes": sorted(part.count(k) for k in range(3)), "sum": t.sum_up(sys.argv[2])["similar"]}))
`;
      const out = python(code, folder) as { allowed: boolean[]; surprise: number; surpriseByHand: number; whole: number[]; byHand: number; p: number[]; pByHand: number[]; place: number; together: boolean; sizes: number[]; sum: Record<string, unknown> };
      // a made molecule keeps the bead 01 of its parent: the tiles 0, 1, 4 and 5 hold one of its atoms and are out
      expect(out.allowed).toEqual([false, false, true, true, false, false]);
      expect(out.surprise).toBeCloseTo(out.surpriseByHand, 5);
      for (const w of out.whole) expect(w).toBeCloseTo(out.byHand, 6);
      out.p.forEach((p, i) => expect(p).toBeCloseTo(out.pByHand[i % 6], 6));
      expect(out.place).toBe(0); // 01|2 has the highest score of the four
      expect(out.together).toBe(true);
      expect(out.sizes).toEqual([3, 3, 5]);
      expect(out.sum).toMatchObject({ molecules: 10, network: 50, weights: 50, "among the first three, network": 90, "only the network": 5, "only the weights": 5 });
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe("the trees that name bead types", () => {
  it.skipIf(!has("sklearn"))("count, answer and read back in TypeScript as in Python, also with more than 255 mixed leaves", () => {
    const folder = mkdtempSync(join(tmpdir(), "barback-trees-"));
    try {
      const code = `
import json, random, sys
sys.path.insert(0, sys.argv[1])
import train_trees as t
features = json.loads(open(sys.argv[1] + "/../src/data/typetrees.json", encoding="utf8").read())["atomFeatures"]
away = [features.index(f"{k} bonds away") for k in t.SHELLS]
pick, names = random.Random(5), ["C1", "P2", "Q5", "SN4a"]
beads = []
for k in range(900):
    atoms = [sorted(pick.sample(range(8), 2)) for _ in range(5)]
    for i, a in enumerate(atoms[2:]):
        a.append(away[i])
    kind = pick.choice(names)
    beads.append({"molecule": k // 3, "type": kind, "same": k, "atoms": atoms, "weight": [1, pick.choice([0.5, 1]), 0, 0, 0], "bonds": [[i, i + 1, [0]] for i in range(4)], "extra": [0.5, 1 if kind == "Q5" else 0, 0, 0]})
# beads that are the same but for the type make leaves of several types
beads += [{**b, "type": pick.choice(names)} for b in beads for _ in range(pick.randrange(14))]
data = {"atomFeatures": features}
file, model, columns = t.train(beads, data, names)
t.write(sys.argv[2] + "/trees.json", file)
some = beads[:40]
print(json.dumps({"beads": some, "rows": t.table(some, data).tolist(), "answers": t.answers(model, columns, some, data, names).tolist()}))
`;
      const out = python(code, folder) as { beads: BeadGraph[]; rows: number[][]; answers: number[][] };
      const file = JSON.parse(readFileSync(join(folder, "trees.json"), "utf8")) as TypeTreesFile;
      expect(file.trained.molecules).toBe(300);
      expect(file.mixed.length).toBeGreaterThan(255);
      const trees = readTypeTrees(file);
      out.beads.forEach((b, i) => {
        expect([...beadCounts(b, file.shells)]).toEqual(out.rows[i]);
        treeTypes(trees, b).forEach((p, k) => expect(p).toBeCloseTo(out.answers[i][k], 3));
      });
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe("the library of published models", () => {
  it.skipIf(!has("rdkit"))("gives an atom that no bead lists to the bead with most of its neighbours, and writes the charge state of a peptide", () => {
    const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import build_library as b
from rdkit import Chem
# a chain 0-1-2-3-4-5 with 6 on 2 and 3: 6 and 3 are in no bead
groups = [{0, 1, 2}, {4, 5}]
got = b.give_unlisted([["C", 2]] * 7, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [3, 6]], groups)
try:
    b.give_unlisted([["C", 2]] * 2, [], [{0}])
    lone = "taken"
except ValueError as e:
    lone = str(e)
peptide = Chem.MolFromSequence("GDG")
atoms = [[a.GetSymbol(), a.GetTotalNumHs()] for a in peptide.GetAtoms()]
for a, h in zip(peptide.GetAtoms(), atoms):
    name = (a.GetPDBResidueInfo().GetResidueNumber(), a.GetPDBResidueInfo().GetName().strip())
    h[1] = {(1, "N"): 3, (2, "OD1"): 0, (2, "OD2"): 0, (3, "OXT"): 0}.get(name, h[1])
print(json.dumps({"groups": [sorted(g) for g in groups], "got": [sorted(g) for g in got], "lone": lone, "smiles": b.peptide_smiles(peptide, atoms)}))
`;
    const out = python(code, "") as { groups: number[][]; got: number[][]; lone: string; smiles: string };
    expect(out.got.flat().sort()).toEqual([3, 6]);
    expect(out.groups.flat().sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(out.groups).toEqual([[0, 1, 2], [3, 4, 5, 6]]);
    expect(out.lone).toMatch(/atom 1 is bonded to no bead/);
    expect(out.smiles).toBe("[NH3+]CC(=O)N[C@@H](CC(=O)[O-])C(=O)NCC(=O)[O-]");
  });

  it("holds the amino acids as Martini 3 has them, and steroids with every heavy atom in a bead", () => {
    const beads = (id: string) => library().find((m) => m.id === id)!.beads.map((b) => b.type);
    // Souza et al. 2021: Trp TC4 TN6d TC5 TC5 TC5, Phe SC4 TC5 TC5, Lys SC3 SQ4p, Asp SQ5n; the backbone P2, the ends Q5
    expect(beads("GTRPG")).toEqual(["Q5", "P2", "TC4", "TN6d", "TC5", "TC5", "TC5", "Q5"]);
    expect(beads("GPHEG")).toEqual(["Q5", "P2", "SC4", "TC5", "TC5", "Q5"]);
    expect(beads("GLYSG")).toEqual(["Q5", "P2", "SC3", "SQ4p", "Q5"]);
    expect(beads("GASPG")).toEqual(["Q5", "P2", "SQ5n", "Q5"]);
    const steroids = library().filter((m) => m.src === "ste");
    expect(steroids).toHaveLength(18);
    for (const m of steroids) expect(new Set(m.beads.flatMap((b) => b.atoms)).size, m.id).toBe(m.chem.atoms.length);
  });
});
