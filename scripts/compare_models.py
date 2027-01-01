#!/usr/bin/env python3
"""
Which kind of model names bead types best? The same published beads, the same folds and the same question as
scripts/benchmark.ts ("same type for the published atoms"), answered by other families of models.

  npx vite-node scripts/export_beads.ts -- beads.json [other.json]
  python scripts/compare_models.py beads.json --out validation/model-comparison.json [--curve] [--only rf,logreg] [--save folder]

Needs numpy and scikit-learn. Every model gets one fixed setting, written below; none was tuned on the folds. The
answers of the code that ships (the graph neural network, the trees and the two together) are measured by
scripts/benchmark.ts on the same beads and folds; src/lib/provenance.ts puts the two tables side by side. A bead whose atoms and surroundings occur n times in the training molecules counts
1/sqrt(n) there, as in scripts/train_types.py. With --curve, the models are also trained on a part of the training
molecules of every fold, to see whether more published models would still help. When beads.json holds the beads
of another data set (`external`), every model is also trained on the whole library and asked for those; a bead of
a type that the library does not hold counts as wrong, as it does in scripts/benchmark.ts. With --save, the models
trained on the whole library are kept in that folder (joblib), one file a model; `read_model` reads one back.
"""
import argparse
import json
import re
import time
import zlib
from collections import Counter
from pathlib import Path

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import ExtraTreesClassifier, HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import MaxAbsScaler
from sklearn.svm import LinearSVC

BINS = 2048
JOBS = 3


def split_type(name):
    m = re.match(r"^([ST]?)([PNCXQDWU])(\d?)([a-z]*)$", name)
    if not m:
        raise ValueError(f"{name} is not a Martini 3 bead type")
    return m[1] or "R", m[2] + m[3], m[4]


def crc(x):
    return zlib.crc32(repr(x).encode())


def features(bead, n_features, shells):
    """Counts of what the atoms of the bead and the atoms around it are, and a fingerprint of their surroundings
    (Weisfeiler-Lehman labels of radius 0, 1 and 2, hashed into BINS counts)."""
    atoms, weight = bead["atoms"], bead["weight"]
    n = len(atoms)
    counts = np.zeros((2 + len(shells), n_features))
    for i, active in enumerate(atoms):
        if weight[i] > 0:
            counts[0, active] += weight[i]
            counts[1, active] += 1
        else:
            for k, shell in enumerate(shells):
                if shell in active:
                    counts[2 + k, active] += 1
    nbr = [[] for _ in range(n)]
    for i, j, kind in bead["bonds"]:
        nbr[i].append((tuple(kind), j))
        nbr[j].append((tuple(kind), i))
    label = [crc(tuple(sorted(a))) for a in atoms]
    prints = np.zeros(BINS)
    for radius in range(3):
        for i in range(n):
            if weight[i] > 0:
                prints[crc((radius, label[i])) % BINS] += 1
        label = [crc((label[i], tuple(sorted((kind, label[j]) for kind, j in nbr[i])))) for i in range(n)]
    return np.concatenate([counts.ravel(), prints, np.asarray(bead["extra"], dtype=float)])


MODELS = {
    "nearest published bead": lambda: KNeighborsClassifier(n_neighbors=1, metric="cosine", algorithm="brute"),
    "5 nearest beads": lambda: KNeighborsClassifier(n_neighbors=5, weights="distance", metric="cosine", algorithm="brute"),
    "logistic regression": lambda: LogisticRegression(C=1.0, max_iter=3000),
    "linear support vectors": lambda: LinearSVC(C=0.5, max_iter=5000),
    "random forest": lambda: RandomForestClassifier(n_estimators=500, n_jobs=JOBS, random_state=0),
    "extremely randomized trees": lambda: ExtraTreesClassifier(n_estimators=500, n_jobs=JOBS, random_state=0),
    "gradient boosting": lambda: HistGradientBoostingClassifier(max_iter=100, learning_rate=0.1, max_leaf_nodes=15, random_state=0),
    "multilayer perceptron": lambda: MLPClassifier(hidden_layer_sizes=(256, 128), max_iter=400, random_state=0),
}
TAKES_WEIGHTS = {"logistic regression", "linear support vectors", "random forest", "extremely randomized trees", "gradient boosting"}


def fitted(name, x_train, y_train, w_train):
    """The scaling and the model of that name, trained on these beads."""
    scale = MaxAbsScaler().fit(x_train)
    model = MODELS[name]()
    if name in TAKES_WEIGHTS:
        model.fit(scale.transform(x_train), y_train, sample_weight=w_train)
    else:
        model.fit(scale.transform(x_train), y_train)
    return scale, model


def given_by(scale, model, x_test, allowed):
    """The type the model gives each test bead, among the types its charge allows."""
    b = scale.transform(x_test)
    score = model.predict_proba(b) if hasattr(model, "predict_proba") else model.decision_function(b)
    if score.ndim == 1:  # two classes only
        score = np.stack([-score, score], 1)
    score = np.where(allowed[:, model.classes_], score, -np.inf)
    return model.classes_[score.argmax(1)]


def answers(name, x_train, y_train, w_train, x_test, allowed):
    return given_by(*fitted(name, x_train, y_train, w_train), x_test, allowed)


def write_model(folder, name, scale, model, columns, types, trained):
    """Writes one trained model with what is needed to ask it again: the columns of `features` it reads, the names
    of the types its classes stand for, what it was trained on and the version of scikit-learn that wrote it."""
    path = Path(folder) / f"{name.replace(' ', '-')}.joblib"
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"name": name, "setting": repr(model), "scale": scale, "model": model, "columns": np.asarray(columns), "types": list(types), "bins": BINS,
                 "trained": trained, "scikit-learn": sklearn.__version__}, path, compress=3)
    return path


def read_model(path):
    """A model written by `write_model`. Fails when another version of scikit-learn wrote it: its trees and weights are
    not promised to read the same there."""
    file = joblib.load(path)
    if file["scikit-learn"] != sklearn.__version__:
        raise ValueError(f"{path} was written by scikit-learn {file['scikit-learn']}, this is {sklearn.__version__}")
    return file


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("beads")
    parser.add_argument("--out", default="validation/model-comparison.json")
    parser.add_argument("--only", default="")
    parser.add_argument("--curve", action="store_true")
    parser.add_argument("--save", help="keep the models trained on the whole library in this folder")
    args = parser.parse_args()
    data = json.loads(Path(args.beads).read_text())
    beads, molecules = data["beads"], data["molecules"]
    names = sorted({b["type"] for b in beads})
    number = {t: i for i, t in enumerate(names)}
    parts = [split_type(t) for t in names]
    charged = np.array([p[1][0] in "QD" for p in parts])
    shells = [data["atomFeatures"].index(f"{k} bonds away") for k in (1, 2, 3)]
    x = np.stack([features(b, len(data["atomFeatures"]), shells) for b in beads])
    x = x[:, x.any(0)]
    y = np.array([number[b["type"]] for b in beads])
    molecule = np.array([b["molecule"] for b in beads])
    same = np.array([b["same"] for b in beads])
    carries = np.array([b["extra"][1] + b["extra"][2] > 0 for b in beads])
    allowed = carries[:, None] == charged[None]
    tested = np.array([molecules[m]["tested"] for m in molecule])
    print(f"{len(beads)} beads of {len(molecules)} molecules, {len(names)} types, {x.shape[1]} numbers per bead; {tested.sum()} beads of {sum(m['tested'] for m in molecules)} molecules are tested", flush=True)

    chosen = [m for m in MODELS if not args.only or m in args.only.split(",")]
    shares = [0.25, 0.5, 0.75, 1.0] if args.curve else [1.0]
    result = {"beads": int(tested.sum()), "molecules": int(sum(m["tested"] for m in molecules)), "types": len(names), "numbers per bead": int(x.shape[1]), "settings": {m: repr(MODELS[m]()) for m in chosen}, "folds": {}}
    for kind in ("random", "similar"):
        fold = np.array([molecules[m][kind] for m in molecule])
        fold_of = np.array([m[kind] for m in molecules])
        rows = {}
        for name in chosen:
            for share in shares:
                start = time.time()
                given = np.full(len(beads), -1)
                for k in range(int(fold.max()) + 1):
                    keep = np.flatnonzero(fold_of != k)
                    if share < 1:
                        keep = np.random.default_rng(1000 * k + int(100 * share)).permutation(keep)[: max(1, round(share * len(keep)))]
                    train = np.isin(molecule, keep)
                    test = (fold == k) & tested
                    often = Counter(same[train])
                    weights = np.array([often[s] ** -0.5 for s in same[train]])
                    given[test] = answers(name, x[train], y[train], weights, x[test], allowed[test])
                right = given[tested] == y[tested]
                level = np.array([parts[g][1] == parts[t][1] for g, t in zip(given[tested], y[tested])])
                size = np.array([parts[g][0] == parts[t][0] for g, t in zip(given[tested], y[tested])])
                row = {"same type, %": round(100 * right.mean(), 1), "same family and level, %": round(100 * level.mean(), 1), "same size, %": round(100 * size.mean(), 1), "seconds": round(time.time() - start, 1)}
                rows[name if share == 1 else f"{name}, {int(100 * share)} % of the training molecules"] = row
                print(f"{kind:8} {name:28} {int(100 * share):3d} %  same type {row['same type, %']:5.1f}  family and level {row['same family and level, %']:5.1f}  size {row['same size, %']:5.1f}  {row['seconds']:6.1f} s", flush=True)
        result["folds"][kind] = rows
    outside = data.get("external", [])
    often = Counter(same)
    weights = np.array([often[s] ** -0.5 for s in same])
    whole = {name: fitted(name, x, y, weights) for name in chosen} if outside or args.save else {}
    columns = np.flatnonzero(np.stack([features(b, len(data["atomFeatures"]), shells) for b in beads]).any(0))
    if outside:
        x_out = np.stack([features(b, len(data["atomFeatures"]), shells) for b in outside])[:, columns]
        truth = [split_type(b["type"]) for b in outside]
        allowed_out = np.array([b["extra"][1] + b["extra"][2] > 0 for b in outside])[:, None] == charged[None]
        rows = {}
        for name in chosen:
            given = [parts[g] for g in given_by(*whole[name], x_out, allowed_out)]
            rows[name] = {"same type, %": round(100 * np.mean([g == t for g, t in zip(given, truth)]), 1), "same family and level, %": round(100 * np.mean([g[1] == t[1] for g, t in zip(given, truth)]), 1), "same size, %": round(100 * np.mean([g[0] == t[0] for g, t in zip(given, truth)]), 1)}
            print(f"external {name:28} 100 %  same type {rows[name]['same type, %']:5.1f}  family and level {rows[name]['same family and level, %']:5.1f}  size {rows[name]['same size, %']:5.1f}", flush=True)
        result["folds"]["external"] = rows
        result["external beads"] = {"asked": len(outside), "of a type that the library does not hold, counted as wrong": sum(b["type"] not in number for b in outside)}
    Path(args.out).write_text(json.dumps(result, indent=1) + "\n")
    print(f"written: {args.out}", flush=True)
    if args.save:
        trained = {"beads": len(beads), "molecules": len(molecules), "source": str(Path(args.beads).name)}
        for name in chosen:
            path = write_model(args.save, name, *whole[name], columns, names, trained)
            print(f"kept: {path} ({path.stat().st_size / 1024:.0f} kB)", flush=True)


if __name__ == "__main__":
    main()
