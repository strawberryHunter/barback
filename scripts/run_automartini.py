#!/usr/bin/env python3
"""
Runs Auto-MartiniM3 on every library molecule of at most 25 heavy atoms (the limit it states), one folder each, for
scripts/compare_automartini.ts.

  python scripts/run_automartini.py <python of an environment with auto_martiniM3> src/data/library.json runs [workers]

Auto-MartiniM3 is GPL-2.0 and is not part of this repository; it is called as a program and nothing is taken from it
but the files it writes. It asks the ALOGPS web service for fragments it has no value for, so the run needs the
network and sends those fragments (never a whole molecule of yours: these are the published library molecules).
A run that takes longer than 300 s counts as no model. The folder also gets smiles_graphs.json: every SMILES as RDKit
reads it (needs rdkit in the Python that runs this script), because Auto-MartiniM3 numbers atoms in SMILES order.
"""
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

from rdkit import Chem

PY, LIBRARY, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
WORKERS = int(sys.argv[4]) if len(sys.argv) > 4 else 3
lib = json.load(open(LIBRARY))["molecules"]
os.makedirs(OUT, exist_ok=True)

graphs = {}
for i, m in enumerate(lib):
    mol = Chem.MolFromSmiles(m["smiles"])
    if mol is None:
        raise ValueError(f"{m['id']}: RDKit does not read {m['smiles']}")
    graphs[i] = {"el": [a.GetSymbol() for a in mol.GetAtoms()], "h": [a.GetTotalNumHs() for a in mol.GetAtoms()], "bonds": [[b.GetBeginAtomIdx(), b.GetEndAtomIdx()] for b in mol.GetBonds()]}
json.dump(graphs, open(os.path.join(OUT, "smiles_graphs.json"), "w"))


def run(i):
    m = lib[i]
    d = os.path.join(OUT, f"{i:03d}")
    done = os.path.join(d, "status.json")
    if os.path.exists(done):
        return json.load(open(done))
    os.makedirs(d, exist_ok=True)
    name = f"M{i:03d}"
    start = time.time()
    try:
        p = subprocess.run(["nice", "-n", "10", PY, "-m", "auto_martiniM3", "--smi", m["smiles"], "--mol", name, "--aa", f"{name}_aa.gro"], cwd=d, env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"), capture_output=True, text=True, timeout=300)
        state = "ok" if os.path.exists(os.path.join(d, f"{name}.itp")) else "no model"
        note = (p.stdout + p.stderr)[-600:]
    except subprocess.TimeoutExpired:
        state, note = "timeout", ""
    status = {"index": i, "id": m["id"], "src": m["src"], "heavy": len(m["atoms"]), "state": state, "seconds": round(time.time() - start, 1), "note": note}
    json.dump(status, open(done, "w"))
    return status


todo = [i for i, m in enumerate(lib) if len(m["atoms"]) <= 25]
print(f"{len(todo)} molecules of at most 25 heavy atoms, {len(lib) - len(todo)} larger ones left out", flush=True)
count = {}
with ThreadPoolExecutor(WORKERS) as pool:
    for n, status in enumerate(pool.map(run, todo), 1):
        count[status["state"]] = count.get(status["state"], 0) + 1
        if n % 20 == 0 or n == len(todo):
            print(f"{n}/{len(todo)} {count}", flush=True)
print("done", count, flush=True)
