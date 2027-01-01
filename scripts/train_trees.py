#!/usr/bin/env python3
"""
Trains the extremely randomized trees that name bead types together with the network (src/lib/typetrees.ts).

  npx vite-node scripts/export_beads.ts -- beads.json
  python scripts/train_trees.py beads.json --out src/data/typetrees.json [--check src/lib/__fixtures__/typetrees.json]
  python scripts/train_trees.py beads.json --folds random --out nets      nets/random-0-trees.json ... for benchmark.ts
  python scripts/train_trees.py beads.json --folds similar --out nets

Needs numpy and scikit-learn. A bead is a row of counts: how many of its atoms have each feature of ATOM_FEATURES
(a shared atom counts half, then once more as a whole), the same for the atoms one, two and three bonds away, and the
four numbers of the bead itself. Beads are weighted as in scripts/train_types.py: 1/sqrt(n) for one that occurs n times
in the training molecules. The settings were chosen on the folds that keep similar molecules together.

The file holds every tree as two bytes a node, a node before its left branch before its right one:
  column, steps   go left when the count is at most steps / 8 (the counts are multiples of 1/8, so this is exact)
  254, type       a leaf of one type
  255, row        a leaf of several types: a row of `mixed`, which goes on in the next node where row is 255
"""
import argparse
import base64
import json
import time
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.ensemble import ExtraTreesClassifier

from compare_models import split_type

TREES, SHARE_OF_COLUMNS = 100, 0.35
SHELLS = (1, 2, 3)
STEP = 8
PURE, MIXED = 254, 255


def counts(bead, n_features, shells):
    """The row of one bead: weighted and whole counts of its atoms, counts of each shell around it, the numbers of the bead."""
    out = np.zeros((2 + len(shells), n_features))
    for active, weight in zip(bead["atoms"], bead["weight"]):
        if weight > 0:
            out[0, active] += weight
            out[1, active] += 1
            continue
        for k, shell in enumerate(shells):
            if shell in active:
                out[2 + k, active] += 1
    return np.concatenate([out.ravel(), np.asarray(bead["extra"], dtype=float)])


def table(beads, data):
    return np.stack([counts(b, len(data["atomFeatures"]), [data["atomFeatures"].index(f"{k} bonds away") for k in SHELLS]) for b in beads])


def packed(tree, columns, mixed, classes):
    """One tree of scikit-learn as bytes, in the form written above. New rows are added to `mixed`."""
    t, out = tree.tree_, bytearray()
    stack = [0]
    while stack:
        k = stack.pop()
        if t.children_left[k] >= 0:
            steps = int(np.floor(t.threshold[k] * STEP + 1e-9))
            if not 0 <= steps <= 255:
                raise ValueError(f"a count is split at {t.threshold[k]}, which does not fit one byte")
            out += bytes((int(columns[t.feature[k]]), steps))
            stack += [t.children_right[k], t.children_left[k]]
            continue
        share = t.value[k][0] / t.value[k][0].sum()
        found = np.flatnonzero(share)
        if len(found) == 1:
            out += bytes((PURE, int(classes[found[0]])))
            continue
        row = tuple((int(classes[c]), round(float(share[c]), 4)) for c in found)
        place = mixed.setdefault(row, len(mixed))
        while place >= 255:
            out += bytes((MIXED, 255))
            place -= 255
        out += bytes((MIXED, place))
    return bytes(out)


def train(beads, data, names, seed=0):
    """The file form of the trees for these beads. Columns that say nothing in them are left out."""
    x = table(beads, data)
    columns = np.flatnonzero(x.max(0) > x.min(0))
    if len(columns) >= PURE or len(names) > 255:
        raise ValueError(f"{len(columns)} columns and {len(names)} types do not fit one byte each")
    if not np.allclose(x * STEP, np.round(x * STEP)):
        raise ValueError(f"a count is no multiple of 1/{STEP}")
    often = Counter(b["same"] for b in beads)
    model = ExtraTreesClassifier(TREES, max_features=SHARE_OF_COLUMNS, n_jobs=2, random_state=seed)
    model.fit(x[:, columns], [names.index(b["type"]) for b in beads], sample_weight=[often[b["same"]] ** -0.5 for b in beads])
    mixed = {}
    trees = [base64.b64encode(packed(t, range(len(columns)), mixed, model.classes_)).decode() for t in model.estimators_]
    file = {"atomFeatures": data["atomFeatures"], "shells": list(SHELLS), "columns": columns.tolist(), "types": names, "mixed": [[list(p) for p in row] for row in mixed], "trees": trees,
            "trained": {"beads": len(beads), "molecules": len({b["molecule"] for b in beads})}}
    return file, model, columns


def answers(model, columns, beads, data, names):
    """Probability of every type for every bead by scikit-learn itself; only Q and D beads carry a charge."""
    p = np.zeros((len(beads), len(names)))
    p[:, model.classes_] = model.predict_proba(table(beads, data)[:, columns])
    charged = np.array([split_type(t)[1][0] in "QD" for t in names])
    carries = np.array([b["extra"][1] + b["extra"][2] > 0 for b in beads])
    p = np.where(carries[:, None] == charged[None], p, 0)
    return p / np.maximum(p.sum(1, keepdims=True), 1e-300)


def write(path, file):
    Path(path).write_text(json.dumps(file, separators=(",", ":")) + "\n", encoding="utf8")
    return Path(path).stat().st_size / 1024


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("beads", help="written by scripts/export_beads.ts")
    ap.add_argument("--out", required=True, help="the file of the trees, or the folder for the trees of the folds")
    ap.add_argument("--folds", choices=["random", "similar"], help="train without each fold in turn instead")
    ap.add_argument("--check", help="also write a few beads with the answers of scikit-learn, for src/lib/typetrees.test.ts")
    a = ap.parse_args()
    data = json.loads(Path(a.beads).read_text(encoding="utf8"))
    beads, started = data["beads"], time.time()
    names = sorted({b["type"] for b in beads})
    if not a.folds:
        file, model, columns = train(beads, data, names)
        size = write(a.out, file)
        print(f"{a.out}: {size:.0f} kB, {TREES} trees on {len(columns)} counts, trained on {len(beads)} beads, {time.time() - started:.0f} s")
        if a.check:
            some = beads[:: len(beads) // 24]
            rows = [{"graph": {k: b[k] for k in ("atoms", "weight", "bonds", "extra")}, "best": [[names[t], round(float(p[t]), 6)] for t in np.argsort(-p)[:5]]} for b, p in zip(some, answers(model, columns, some, data, names))]
            Path(a.check).write_text(json.dumps(rows, separators=(",", ":")) + "\n", encoding="utf8")
        return
    folder = Path(a.out)
    folder.mkdir(parents=True, exist_ok=True)
    fold = [m[a.folds] for m in data["molecules"]]
    done = good = 0
    for k in sorted(set(fold)):
        inside = [b for b in beads if fold[b["molecule"]] != k]
        outside = [b for b in beads if fold[b["molecule"]] == k]
        file, model, columns = train(inside, data, names)
        write(folder / f"{a.folds}-{k}-trees.json", file)
        good += sum(names[t] == b["type"] for t, b in zip(answers(model, columns, outside, data, names).argmax(1), outside))
        done += len(outside)
    print(f"{a.folds}: {done} beads left out in turn, {100 * good / done:.1f} % named as published, {time.time() - started:.0f} s")


if __name__ == "__main__":
    main()
