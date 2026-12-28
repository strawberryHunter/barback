#!/usr/bin/env python3
"""
Trains the graph neural network that names bead types (src/lib/typenet.ts) on the published beads.

  npx vite-node scripts/export_beads.ts -- beads.json
  python scripts/train_types.py beads.json --out src/data/typenet.json                 the network that ships
  python scripts/train_types.py beads.json --out typenet.json --checkpoint typenet.pt  and its exact weights, to keep
  python scripts/train_types.py beads.json --folds random --out nets                   one file per fold for benchmark.ts:
  python scripts/train_types.py beads.json --folds similar --out nets                  nets/random-0.json ... nets/similar-9.json

Needs torch and numpy. Several networks are trained side by side from different starts and their answers are averaged.
A bead whose atoms and surroundings occur n times counts 1/sqrt(n), so that a series of nucleotides does not drown
the rest. In a run over folds nothing of the molecules left out is used, not even how often a bead occurs in them.
The weights are written as whole numbers from -127 to 127 with one factor per column; the answers of the written
network, not of the exact one, are what is reported here and what scripts/benchmark.ts tests.
"""
import argparse
import base64
import json
import math
import re
import time
from collections import Counter
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HIDDEN, LAYERS, NETWORKS = 48, 4, 3
EPOCHS, BATCH, RATE, DECAY, DROPOUT, SMOOTHING = 40, 64, 3e-3, 1e-2, 0.2, 0.05


def split_type(name):
    """("S", "N4", "a") of SN4a, as splitType in src/lib/typing.ts."""
    m = re.match(r"^([ST]?)([PNCXQDWU])(\d?)([a-z]*)$", name)
    if not m:
        raise ValueError(f"{name} is not a Martini 3 bead type")
    return m[1] or "R", m[2] + m[3], m[4]


class Types:
    """The types the network can name and the parts they are made of."""

    def __init__(self, names):
        self.names = sorted(names)
        split = [split_type(t) for t in self.names]
        self.parts = [sorted({s[k] for s in split}) for k in range(3)]
        self.part_of = [torch.tensor([self.parts[k].index(s[k]) for s in split]) for k in range(3)]
        self.charged = torch.tensor([s[1][0] in "QD" for s in split])
        self.number = {t: i for i, t in enumerate(self.names)}


def tensors(beads, features, kinds, types):
    """A batch as padded tensors: atoms, weights in the bead, which rows are atoms, bonds by kind, extra numbers, allowed types."""
    n = max(len(b["atoms"]) for b in beads)
    x, weight, real = torch.zeros(len(beads), n, features), torch.zeros(len(beads), n), torch.zeros(len(beads), n)
    bonds = torch.zeros(len(beads), kinds, n, n)
    for k, b in enumerate(beads):
        for i, active in enumerate(b["atoms"]):
            x[k, i, active] = 1
        weight[k, : len(b["weight"])] = torch.tensor(b["weight"], dtype=torch.float32)
        real[k, : len(b["atoms"])] = 1
        for i, j, kind in b["bonds"]:
            for c in kind:
                bonds[k, c, i, j] = bonds[k, c, j, i] = 1
    extra = torch.tensor([b["extra"] for b in beads], dtype=torch.float32)
    carries = (extra[:, 1] + extra[:, 2]) > 0
    return x, weight, real, bonds, extra, carries[:, None] == types.charged[None]


class Networks(torch.nn.Module):
    """NETWORKS networks at once: the first dimension of every weight tells them apart."""

    def __init__(self, features, kinds, extra, types):
        super().__init__()
        self.types, self.kinds = types, kinds
        self.p = torch.nn.ParameterDict()

        def layer(name, rows, columns):
            self.p[f"{name}_w"] = torch.nn.Parameter(torch.randn(NETWORKS, rows, columns) * math.sqrt(2 / (rows + columns)))
            self.p[f"{name}_b"] = torch.nn.Parameter(torch.zeros(NETWORKS, 1, columns))

        layer("in", features, HIDDEN)
        for l in range(LAYERS):
            for c in range(kinds):
                self.p[f"m{l}{c}"] = torch.nn.Parameter(torch.randn(NETWORKS, HIDDEN, HIDDEN) * 0.5 / math.sqrt(HIDDEN))
            layer(f"u{l}", HIDDEN, HIDDEN)
            layer(f"v{l}", HIDDEN, HIDDEN)
        layer("r1", 3 * HIDDEN + extra, HIDDEN)
        for k in range(3):
            layer(f"o{k}", HIDDEN, len(types.parts[k]))
        layer("full", HIDDEN, len(types.names))

    def layer(self, name, x):
        w, b = self.p[f"{name}_w"], self.p[f"{name}_b"]
        return (torch.bmm(x.reshape(NETWORKS, -1, x.shape[-1]), w) + b).reshape(*x.shape[:-1], -1)

    def forward(self, x, weight, real, bonds, extra):
        h = torch.relu(self.layer("in", x[None].expand(NETWORKS, -1, -1, -1)))
        for l in range(LAYERS):
            message = h
            for c in range(self.kinds):
                sent = torch.bmm(h.reshape(NETWORKS, -1, HIDDEN), self.p[f"m{l}{c}"]).reshape(h.shape)
                message = message + torch.einsum("bij,sbjh->sbih", bonds[:, c], sent)
            z = F.dropout(torch.relu(self.layer(f"u{l}", message)), DROPOUT, self.training)
            h = (h + self.layer(f"v{l}", z)) * real[None, :, :, None]
            h = h / (h.pow(2).mean(-1, keepdim=True) + 1).sqrt()
        bead = torch.einsum("bi,sbih->sbh", weight, h) / 3
        most = h.masked_fill((weight == 0)[None, :, :, None], -1e9).amax(2)
        around = torch.einsum("bi,sbih->sbh", real * (weight == 0), h) / 6
        z = torch.relu(self.layer("r1", torch.cat([bead, most, around, extra[None].expand(NETWORKS, -1, -1)], -1)))
        z = F.dropout(z, DROPOUT, self.training)
        return sum(self.layer(f"o{k}", z)[..., self.types.part_of[k]] for k in range(3)) + self.layer("full", z)


def train(beads, data, types, seed):
    torch.manual_seed(seed)
    order = np.random.default_rng(seed)
    net = Networks(len(data["atomFeatures"]), len(data["bondKinds"]), len(data["extra"]), types)
    optimizer = torch.optim.AdamW(net.parameters(), lr=RATE, weight_decay=DECAY)
    often = Counter(b["same"] for b in beads)
    beads = sorted(beads, key=lambda b: len(b["atoms"]))  # beads of one size together, so that little is padded
    batches = []
    for i in range(0, len(beads), BATCH):
        part = beads[i : i + BATCH]
        batches.append((tensors(part, len(data["atomFeatures"]), len(data["bondKinds"]), types)[:5], torch.tensor([types.number[b["type"]] for b in part]),
                        torch.tensor([often[b["same"]] ** -0.5 for b in part], dtype=torch.float32)))
    step, steps = 0, EPOCHS * len(batches)
    for _ in range(EPOCHS):
        for k in order.permutation(len(batches)):
            inputs, wanted, counts = batches[k]
            for group in optimizer.param_groups:
                group["lr"] = RATE * min(1, (step + 1) / 100) * 0.5 * (1 + math.cos(math.pi * step / steps))
            log_p = F.log_softmax(net(*inputs), -1)
            loss = -(1 - SMOOTHING) * log_p[:, torch.arange(len(wanted)), wanted] - SMOOTHING * log_p.mean(-1)
            optimizer.zero_grad()
            ((loss * counts).sum(-1) / counts.sum()).sum().backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
            optimizer.step()
            step += 1
    return net.eval()


def rounded(net):
    """Puts every weight on 255 steps, one factor per column, and returns the file form of the networks."""
    out = [{} for _ in range(NETWORKS)]
    with torch.no_grad():
        for name, tensor in net.p.items():
            for s in range(NETWORKS):
                w = tensor[s].numpy().astype(np.float64)
                # a row of offsets has one number per column: its factor is that number, so it stays exact
                scale = np.maximum(np.abs(w).max(0), 1e-12) / 127
                whole = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
                scale = np.array([float(f"{x:.6g}") for x in scale])
                tensor[s] = torch.from_numpy(whole * scale)
                out[s][name] = {"shape": list(w.shape), "scale": scale.tolist(), "bytes": base64.b64encode(whole.tobytes()).decode()}
    return out


def answers(net, beads, data, types):
    out = []
    with torch.no_grad():
        for i in range(0, len(beads), 128):
            *inputs, allowed = tensors(beads[i : i + 128], len(data["atomFeatures"]), len(data["bondKinds"]), types)
            out.append(F.softmax(net(*inputs).masked_fill(~allowed[None], -math.inf), -1).mean(0))
    return torch.cat(out).numpy()


def checkpoint(path, net, data, types, beads):
    """Keeps the exact weights (torch.save), before `write` puts them on 255 steps: to train further from, or to write
    another file form. `restore` reads it back."""
    torch.save({"weights": {name: tensor.detach().clone() for name, tensor in net.p.items()},
                "settings": {"hidden": HIDDEN, "layers": LAYERS, "networks": NETWORKS, "epochs": EPOCHS, "batch": BATCH, "rate": RATE, "decay": DECAY, "dropout": DROPOUT, "smoothing": SMOOTHING},
                "types": types.names, "atomFeatures": data["atomFeatures"], "bondKinds": data["bondKinds"], "extra": len(data["extra"]),
                "trained": {"beads": len(beads), "molecules": len({b["molecule"] for b in beads})}}, path)
    return Path(path).stat().st_size / 1024


def restore(path):
    """The networks of a checkpoint and the types they name. Fails when the file was trained with other sizes."""
    kept = torch.load(path, weights_only=True)
    sizes = kept["settings"]
    if (sizes["hidden"], sizes["layers"], sizes["networks"]) != (HIDDEN, LAYERS, NETWORKS):
        raise ValueError(f"{path} holds {sizes['networks']} networks of {sizes['layers']} layers of {sizes['hidden']}, this script builds {NETWORKS} of {LAYERS} of {HIDDEN}")
    types = Types(kept["types"])
    net = Networks(len(kept["atomFeatures"]), len(kept["bondKinds"]), kept["extra"], types)
    with torch.no_grad():
        for name, tensor in kept["weights"].items():
            net.p[name].copy_(tensor)
    return net.eval(), types, kept


def write(path, net, data, types, beads):
    file = {"atomFeatures": data["atomFeatures"], "hidden": HIDDEN, "layers": LAYERS, "types": types.names, "parts": types.parts, "networks": rounded(net),
            "trained": {"beads": len(beads), "molecules": len({b["molecule"] for b in beads})}}
    Path(path).write_text(json.dumps(file, separators=(",", ":")) + "\n", encoding="utf8")
    return Path(path).stat().st_size / 1024


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("beads", help="written by scripts/export_beads.ts")
    ap.add_argument("--out", required=True, help="the file of the network, or the folder for the networks of the folds")
    ap.add_argument("--folds", choices=["random", "similar"], help="train without each fold in turn instead")
    ap.add_argument("--only", help="only these folds, for example 0,1,2")
    ap.add_argument("--check", help="also write a few beads with the answers of the network, for src/lib/typenet.test.ts")
    ap.add_argument("--checkpoint", help="also keep the exact weights of the network that ships in this file (.pt)")
    ap.add_argument("--threads", type=int, default=2)
    a = ap.parse_args()
    torch.set_num_threads(a.threads)
    data = json.loads(Path(a.beads).read_text(encoding="utf8"))
    beads = data["beads"]
    types = Types({b["type"] for b in beads})
    started = time.time()
    if not a.folds:
        net = train(beads, data, types, 1)
        if a.checkpoint:
            print(f"{a.checkpoint}: {checkpoint(a.checkpoint, net, data, types, beads):.0f} kB, the exact weights")
        size = write(a.out, net, data, types, beads)
        right = np.mean([types.names[k] == b["type"] for k, b in zip(answers(net, beads, data, types).argmax(1), beads)])
        print(f"{a.out}: {size:.0f} kB, trained on {len(beads)} beads, names {100 * right:.1f} % of them as published, {time.time() - started:.0f} s")
        if a.check:
            some = beads[:: len(beads) // 24]
            rows = [{"graph": {k: b[k] for k in ("atoms", "weight", "bonds", "extra")}, "best": [[types.names[t], round(float(p[t]), 6)] for t in np.argsort(-p)[:5]]} for b, p in zip(some, answers(net, some, data, types))]
            Path(a.check).write_text(json.dumps(rows, separators=(",", ":")) + "\n", encoding="utf8")
        return
    folder = Path(a.out)
    folder.mkdir(parents=True, exist_ok=True)
    fold = [m[a.folds] for m in data["molecules"]]
    done = good = 0
    for k in sorted(set(fold)) if not a.only else [int(x) for x in a.only.split(",")]:
        inside = [b for b in beads if fold[b["molecule"]] != k]
        outside = [b for b in beads if fold[b["molecule"]] == k]
        net = train(inside, data, types, 100 + k)
        write(folder / f"{a.folds}-{k}.json", net, data, types, inside)
        good += sum(types.names[t] == b["type"] for t, b in zip(answers(net, outside, data, types).argmax(1), outside))
        done += len(outside)
        print(f"{a.folds} fold {k}: {len(outside)} beads left out, so far {100 * good / done:.1f} % named as published, {time.time() - started:.0f} s", flush=True)


if __name__ == "__main__":
    main()
