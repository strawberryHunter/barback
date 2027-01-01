#!/usr/bin/env python3
"""
Trains the graph neural network that names bead types (src/lib/typenet.ts) on the published beads.

  npx vite-node scripts/export_beads.ts -- --net beads-net.json
  python scripts/train_types.py beads-net.json --out src/data/typenet.json [--freesolv freesolv_v2.json] [--checkpoint typenet.pt]
  python scripts/train_types.py beads-net.json --folds random --out nets [--freesolv freesolv_v2.json] [--workers 10]
  python scripts/train_types.py beads-net.json --folds similar --out nets [--freesolv freesolv_v2.json] [--workers 10]

Needs torch and numpy. Three networks are trained side by side from different starts and their answers are averaged.
Uses a multi-shell readout (bead sum, bead max, 1-bond shell, 2-to-5-bond outer shell), hierarchical multi-task
auxiliary loss (size, family+level, labels) + polarity-ladder ordinal distance penalty, and optional physics-informed
hydration free energy auxiliary supervision from leak-free FreeSolv experimental ΔG_hyd values (the auxiliary head is
dropped when writing typenet.json so it adds zero inference bytes).
"""
import argparse
import base64
import json
import math
import os
import re
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HIDDEN, LAYERS, NETWORKS = 48, 4, 3
EPOCHS, BATCH, RATE, DECAY, DROPOUT, SMOOTHING = 55, 64, 3e-3, 1e-2, 0.2, 0.05
MT_WEIGHT, ORD_WEIGHT, HYD_WEIGHT = 0.30, 0.10, 0.15
LADDER = ["P6", "P5", "P4", "P3", "P2", "P1", "N6", "N5", "N4", "N3", "N2", "N1", "C6", "C5", "C4", "C3", "C2", "C1"]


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
        self.ladder = torch.tensor([LADDER.index(s[1]) if s[1] in LADDER else -1 for s in split], dtype=torch.float32)
        self.ladder_mask = self.ladder >= 0
        self.part_mat = []
        for k in range(3):
            mat = torch.zeros(len(self.names), len(self.parts[k]))
            for t_idx in range(len(self.names)):
                mat[t_idx, self.part_of[k][t_idx]] = 1.0
            self.part_mat.append(mat)


def tensors(beads, features, kinds, types, shell1_idx=-1):
    """A batch as padded tensors: atoms, weights, real mask, shell1, shell2+, bonds, extra, allowed types."""
    n = max(len(b["atoms"]) for b in beads)
    bsz = len(beads)
    x = torch.zeros(bsz, n, features)
    weight = torch.zeros(bsz, n)
    real = torch.zeros(bsz, n)
    shell1 = torch.zeros(bsz, n)
    shell2 = torch.zeros(bsz, n)
    bonds = torch.zeros(bsz, kinds, n, n)
    for k, b in enumerate(beads):
        for i, active in enumerate(b["atoms"]):
            x[k, i, active] = 1
            if b["weight"][i] == 0:
                if shell1_idx >= 0 and shell1_idx in active:
                    shell1[k, i] = 1
                else:
                    shell2[k, i] = 1
        weight[k, : len(b["weight"])] = torch.tensor(b["weight"], dtype=torch.float32)
        real[k, : len(b["atoms"])] = 1
        for i, j, kind in b["bonds"]:
            for c in kind:
                bonds[k, c, i, j] = bonds[k, c, j, i] = 1
    extra = torch.tensor([b["extra"] for b in beads], dtype=torch.float32)
    carries = (extra[:, 1] + extra[:, 2]) > 0
    return x, weight, real, shell1, shell2, bonds, extra, carries[:, None] == types.charged[None]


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
        layer("r1", 4 * HIDDEN + extra, HIDDEN)
        for k in range(3):
            layer(f"o{k}", HIDDEN, len(types.parts[k]))
        layer("full", HIDDEN, len(types.names))
        layer("hyd", HIDDEN, 1)  # training-only auxiliary FreeSolv hydration free energy scalar

    def layer(self, name, x):
        w, b = self.p[f"{name}_w"], self.p[f"{name}_b"]
        return (torch.bmm(x.reshape(NETWORKS, -1, x.shape[-1]), w) + b).reshape(*x.shape[:-1], -1)

    def encode(self, x, weight, real, shell1, shell2, bonds, extra):
        h = torch.relu(self.layer("in", x[None].expand(NETWORKS, -1, -1, -1)))
        for l in range(LAYERS):
            message = h
            for c in range(self.kinds):
                sent = torch.bmm(h.reshape(NETWORKS, -1, HIDDEN), self.p[f"m{l}{c}"]).reshape(h.shape)
                message = message + torch.matmul(bonds[:, c].unsqueeze(0), sent)
            z = F.dropout(torch.relu(self.layer(f"u{l}", message)), DROPOUT, self.training)
            h = (h + self.layer(f"v{l}", z)) * real[None, :, :, None]
            h = h / (h.pow(2).mean(-1, keepdim=True) + 1).sqrt()
        bead = torch.einsum("bi,sbih->sbh", weight, h) / 3
        most = h.masked_fill((weight == 0)[None, :, :, None], -1e9).amax(2)
        s1 = torch.einsum("bi,sbih->sbh", shell1, h) / 4
        s2 = torch.einsum("bi,sbih->sbh", shell2, h) / 8
        z = torch.relu(self.layer("r1", torch.cat([bead, most, s1, s2, extra[None].expand(NETWORKS, -1, -1)], -1)))
        return F.dropout(z, DROPOUT, self.training)

    def forward(self, x, weight, real, shell1, shell2, bonds, extra):
        z = self.encode(x, weight, real, shell1, shell2, bonds, extra)
        return sum(self.layer(f"o{k}", z)[..., self.types.part_of[k]] for k in range(3)) + self.layer("full", z)

    def forward_hyd(self, x, weight, real, shell1, shell2, bonds, extra):
        z = self.encode(x, weight, real, shell1, shell2, bonds, extra)
        return self.layer("hyd", z).squeeze(-1)


def _hierarchical_loss(log_p, probs, wanted, counts, types):
    ar = torch.arange(len(wanted))
    ce = -(1 - SMOOTHING) * log_p[:, ar, wanted] - SMOOTHING * log_p.mean(-1)
    if MT_WEIGHT > 0:
        aux = 0.0
        for k, pw in enumerate((0.35, 0.40, 0.25)):
            part_p = (probs @ types.part_mat[k]).clamp(min=1e-7)
            aux = aux + pw * (-torch.log(part_p[:, ar, types.part_of[k][wanted]]))
        ce = ce + MT_WEIGHT * aux
    if ORD_WEIGHT > 0:
        tgt_l = types.ladder[wanted]
        valid = tgt_l >= 0
        if valid.any():
            diff = (types.ladder[None, None, :] - tgt_l[None, :, None]).abs() * types.ladder_mask[None, None, :]
            ce = ce + ORD_WEIGHT * ((probs * diff).sum(-1) / 4.0) * valid[None].float()
    return ((ce * counts).sum(-1) / counts.sum()).sum()


def train(beads, data, types, seed, freesolv=None, hyd_weight=HYD_WEIGHT):
    torch.manual_seed(seed)
    order = np.random.default_rng(seed)
    n_feat = len(data["atomFeatures"])
    n_bond = len(data["bondKinds"])
    n_extra = len(data["extra"])
    shell1_idx = data["atomFeatures"].index("1 bonds away") if "1 bonds away" in data["atomFeatures"] else -1

    net = Networks(n_feat, n_bond, n_extra, types)
    optimizer = torch.optim.AdamW(net.parameters(), lr=RATE, weight_decay=DECAY)
    often = Counter(b["same"] for b in beads)
    beads = sorted(beads, key=lambda b: len(b["atoms"]))
    batches = []
    for i in range(0, len(beads), BATCH):
        part = beads[i : i + BATCH]
        batches.append((
            tensors(part, n_feat, n_bond, types, shell1_idx)[:7],
            torch.tensor([types.number[b["type"]] for b in part]),
            torch.tensor([often[b["same"]] ** -0.5 for b in part], dtype=torch.float32),
        ))

    hyd_batches = []
    if freesolv is not None and hyd_weight > 0:
        mols = freesolv["molecules"]
        fs_beads = freesolv["beads"]
        m_ord = order.permutation(len(mols))
        for i in range(0, len(m_ord), 16):
            m_idxs = m_ord[i : i + 16]
            flat, b_mol, targets = [], [], []
            for local_m, mi in enumerate(m_idxs):
                targets.append(mols[mi]["dG_kcal"])
                for bi in mols[mi]["beads"]:
                    flat.append(fs_beads[bi])
                    b_mol.append(local_m)
            hyd_batches.append((
                tensors(flat, n_feat, n_bond, types, shell1_idx)[:7],
                torch.tensor(b_mol, dtype=torch.long),
                torch.tensor(targets, dtype=torch.float32),
            ))

    step, steps = 0, EPOCHS * len(batches)
    for _ in range(EPOCHS):
        net.train()
        for bi_pos, k in enumerate(order.permutation(len(batches))):
            inputs, wanted, counts = batches[k]
            for group in optimizer.param_groups:
                group["lr"] = RATE * min(1, (step + 1) / 100) * 0.5 * (1 + math.cos(math.pi * step / steps))
            log_p = F.log_softmax(net(*inputs), -1)
            loss = _hierarchical_loss(log_p, log_p.exp(), wanted, counts, types)

            if hyd_batches and bi_pos % 2 == 0:
                hk = int(order.integers(0, len(hyd_batches)))
                h_inputs, h_bmol, h_tgt = hyd_batches[hk]
                pred_b = net.forward_hyd(*h_inputs)
                pred_m = torch.zeros(NETWORKS, len(h_tgt))
                pred_m.scatter_add_(1, h_bmol[None].expand(NETWORKS, -1), pred_b)
                h_loss = F.smooth_l1_loss(pred_m, h_tgt[None].expand(NETWORKS, -1) / 5.0, reduction="none").mean(-1).sum()
                loss = loss + hyd_weight * h_loss

            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
            optimizer.step()
            step += 1
    return net.eval()


def rounded(net):
    """Puts every inference weight on 255 steps, one factor per column (drops training-only `hyd_*` head)."""
    out = [{} for _ in range(NETWORKS)]
    with torch.no_grad():
        for name, tensor in net.p.items():
            if name.startswith("hyd_"):
                continue
            for s in range(NETWORKS):
                w = tensor[s].numpy().astype(np.float64)
                scale = np.maximum(np.abs(w).max(0), 1e-12) / 127
                whole = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
                scale = np.array([float(f"{x:.6g}") for x in scale])
                tensor[s] = torch.from_numpy(whole * scale)
                out[s][name] = {"shape": list(w.shape), "scale": scale.tolist(), "bytes": base64.b64encode(whole.tobytes()).decode()}
    return out


def answers(net, beads, data, types):
    shell1_idx = data["atomFeatures"].index("1 bonds away") if "1 bonds away" in data["atomFeatures"] else -1
    out = []
    with torch.no_grad():
        for i in range(0, len(beads), 128):
            *inputs, allowed = tensors(beads[i : i + 128], len(data["atomFeatures"]), len(data["bondKinds"]), types, shell1_idx)
            out.append(F.softmax(net(*inputs).masked_fill(~allowed[None], -math.inf), -1).mean(0))
    return torch.cat(out).numpy()


def checkpoint(path, net, data, types, beads):
    """Keeps the exact weights (torch.save), before `write` puts them on 255 steps."""
    torch.save({
        "weights": {name: tensor.detach().clone() for name, tensor in net.p.items()},
        "settings": {"hidden": HIDDEN, "layers": LAYERS, "networks": NETWORKS, "epochs": EPOCHS, "batch": BATCH, "rate": RATE, "decay": DECAY, "dropout": DROPOUT, "smoothing": SMOOTHING},
        "types": types.names,
        "atomFeatures": data["atomFeatures"],
        "bondKinds": data["bondKinds"],
        "extra": len(data["extra"]),
        "trained": {"beads": len(beads), "molecules": len({b["molecule"] for b in beads})},
    }, path)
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
    file = {
        "atomFeatures": data["atomFeatures"],
        "hidden": HIDDEN,
        "layers": LAYERS,
        "types": types.names,
        "parts": types.parts,
        "networks": rounded(net),
        "trained": {"beads": len(beads), "molecules": len({b["molecule"] for b in beads})},
    }
    Path(path).write_text(json.dumps(file, separators=(",", ":")) + "\n", encoding="utf8")
    return Path(path).stat().st_size / 1024


def _fold_worker(job):
    os.environ["OMP_NUM_THREADS"] = "1"
    os.environ["MKL_NUM_THREADS"] = "1"
    torch.set_num_threads(1)
    kind, k, beads_path, freesolv_path, out_path = job
    data = json.loads(Path(beads_path).read_text(encoding="utf8"))
    freesolv = json.loads(Path(freesolv_path).read_text(encoding="utf8")) if freesolv_path else None
    beads = data["beads"]
    types = Types({b["type"] for b in beads})
    fold = [m[kind] for m in data["molecules"]]
    inside = [b for b in beads if fold[b["molecule"]] != k]
    outside = [b for b in beads if fold[b["molecule"]] == k]
    net = train(inside, data, types, 100 + k, freesolv=freesolv)
    write(out_path, net, data, types, inside)
    good = int(sum(types.names[t] == b["type"] for t, b in zip(answers(net, outside, data, types).argmax(1), outside)))
    return k, good, len(outside)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("beads", help="written by scripts/export_beads.ts -- --net")
    ap.add_argument("--out", required=True, help="the file of the network, or the folder for the networks of the folds")
    ap.add_argument("--freesolv", help="optional leak-free FreeSolv bead graphs JSON for ΔG_hyd physics auxiliary training")
    ap.add_argument("--folds", choices=["random", "similar"], help="train without each fold in turn instead")
    ap.add_argument("--only", help="only these folds, for example 0,1,2")
    ap.add_argument("--workers", type=int, default=1, help="parallel workers for --folds")
    ap.add_argument("--check", help="also write a few beads with the answers of the network, for src/lib/typenet.test.ts")
    ap.add_argument("--checkpoint", help="also keep the exact weights of the network that ships in this file (.pt)")
    ap.add_argument("--threads", type=int, default=2)
    a = ap.parse_args()
    torch.set_num_threads(a.threads)
    data = json.loads(Path(a.beads).read_text(encoding="utf8"))
    freesolv = json.loads(Path(a.freesolv).read_text(encoding="utf8")) if a.freesolv else None
    beads = data["beads"]
    types = Types({b["type"] for b in beads})
    started = time.time()
    if not a.folds:
        net = train(beads, data, types, 1, freesolv=freesolv)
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
    fold_ids = sorted(set(fold)) if not a.only else [int(x) for x in a.only.split(",")]
    jobs = [(a.folds, k, a.beads, a.freesolv, str(folder / f"{a.folds}-{k}.json")) for k in fold_ids]
    done = good = 0
    if a.workers > 1:
        with ProcessPoolExecutor(max_workers=a.workers) as ex:
            for k, g, n in ex.map(_fold_worker, jobs):
                good += g
                done += n
                print(f"{a.folds} fold {k}: {n} beads left out, so far {100 * good / done:.1f} % named as published, {time.time() - started:.0f} s", flush=True)
    else:
        for job in jobs:
            k, g, n = _fold_worker(job)
            good += g
            done += n
            print(f"{a.folds} fold {k}: {n} beads left out, so far {100 * good / done:.1f} % named as published, {time.time() - started:.0f} s", flush=True)


if __name__ == "__main__":
    main()
