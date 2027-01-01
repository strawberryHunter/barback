#!/usr/bin/env python3
"""
Trains the graph neural network that cuts a molecule into beads (src/lib/mapnet.ts) on the published mappings.

  npx vite-node scripts/export_mappings.ts -- mappings.json [made.json]
  python scripts/train_mapnet.py mappings.json --out src/data/mapnet.json --checkpoint mapnet.pt   the network that ships
  python scripts/train_mapnet.py mappings.json --folds similar --out nets      one file per fold for scripts/benchmark.ts
  python scripts/train_mapnet.py mappings.json --choose similar --out choice   training, validation and test molecules
  python scripts/train_mapnet.py mappings.json --sum-up choice --out validation/mapping-split.json    and their results

Needs torch and numpy. The network scores tiles, a mapping has the sum of the scores of its tiles, and the loss is
-log of the probability of the published mapping among all covers of the molecule (a conditional random field; the
sums over covers run over the graph of partial covers of src/lib/lattice.ts). How often the published models use a
fragment is an input, and it is counted without the molecule itself or without all molecules of its cluster, so that
the network learns to do without. A molecule of a cluster of n similar ones counts n^-BALANCE. Molecules that scripts/make_molecules.py made have no
published mapping; of those, MADE counts the wish that the beads they keep from their parents come out again: the
model is asked to make the covers that hold those beads likely, and is left free in the rest of the molecule. A made
molecule is used only where every published molecule it comes from is used. Several networks are
trained from different starts and their scores are averaged. The weights are written as whole numbers from -127 to 127
with one factor per column, and everything reported here is measured with the written weights.

--choose splits the molecules in three: each fifth in turn is the test; the other four fifths are training and
validation, where each quarter in turn is the validation. The settings (CHOICES) that do best on the validation
molecules are trained once more on the four fifths and only then tried on the test molecules. With `similar` a cluster
is never split.
"""
import argparse
import base64
import json
import math
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HIDDEN, LAYERS, READ, NETWORKS = 48, 3, 64, 5
EPOCHS, STEPS, RATE, DECAY, DROPOUT = 100, 6, 3e-3, 1e-2, 0.2
WITHOUT_CLUSTER, BALANCE = 1.0, 0.0  # "all alike": what --choose picks most often (7 times out of 10)
MADE, MADE_ATOMS, MADE_EDGES = 0.3, 20, 4000  # how much the made molecules count, and which of them are small enough to use
PLAIN = False  # weights times the features of the tiles, without the network: the model of src/data/weights.json
# what --choose compares on the validation molecules, as changes of the settings above
SIMPLER = "weights alone"
CHOICES = {SIMPLER: {"PLAIN": True, "RATE": 0.03, "EPOCHS": 40, "WITHOUT_CLUSTER": 0.0, "MADE": 0.0},
           "all alike": {"MADE": 0.0}, "by cluster": {"BALANCE": 0.5, "MADE": 0.0}, "by cluster, twice as long": {"BALANCE": 0.5, "EPOCHS": 200, "MADE": 0.0},
           "by cluster, half with their cluster": {"BALANCE": 0.5, "WITHOUT_CLUSTER": 0.5, "MADE": 0.0},
           "with made molecules": {}, "with made molecules, counting more": {"MADE": 1.0}}
USUAL = dict(CHOICES)
LOG_ODDS = 3  # as in src/lib/mapnet.ts
NEVER = -1e6  # score of a tile that is not tried


class Molecule:
    """A molecule of scripts/export_mappings.ts as arrays."""

    def __init__(self, m, inputs, kinds, features):
        self.id, self.cluster, self.fold, self.trainable = m["id"], m["cluster"], {"random": m["random"], "similar": m["similar"]}, m["trainable"]
        self.at, self.made = m["at"], m.get("made")
        n, tiles = len(m["atoms"]), m["tiles"]
        self.x = torch.zeros(n, inputs)
        for i, on in enumerate(m["atoms"]):
            self.x[i, on] = 1
        ends = [(i, j, k) for a, b, k in m["bonds"] for i, j in ((a, b), (b, a))]
        self.ends = torch.tensor([[e[0] for e in ends], [e[1] for e in ends]], dtype=torch.long)
        self.kinds = torch.zeros(len(ends), kinds)
        for row, (_, _, k) in enumerate(ends):
            self.kinds[row, k] = 1
        self.pools = [torch.tensor([[a for t in tiles for a in t[part]], [i for i, t in enumerate(tiles) for _ in t[part]]], dtype=torch.long) for part in ("own", "shared", "around")]
        self.features = np.zeros((len(tiles), features), dtype=np.float32)
        for row, on in enumerate(m["features"]):
            for k, v in on:
                self.features[row, k] = v
        self.small, self.keys, self.others = np.array(m["small"], dtype=bool), np.array(m["keys"]).T, [np.array(k, dtype=int) for k in m["others"]]
        self.used, self.published = np.array(m["used"], dtype=np.float64), m["published"]
        c = m["covers"]
        self.covers, self.states = np.array([c["from"], c["to"], c["tile"], c["second"]]), c["states"]
        if any(x > y for x, y in zip(c["from"], c["from"][1:])) or any(x >= y for x, y in zip(c["from"], c["to"])):
            raise ValueError(f"{self.id}: the covers are not in the order of their states")  # place() relies on it
        # edges lead to higher states: the level of a state is the longest way to it
        level = np.zeros(self.states, dtype=int)
        for a, b in zip(c["from"], c["to"]):
            level[b] = max(level[b], level[a] + 1)
        self.level = level
        # for telling mappings apart up to the symmetry of the molecule
        self.near = [[] for _ in range(n)]
        for a, b, k in m["bonds"]:
            self.near[a].append(b)
            self.near[b].append(a)
        self.kind = [tuple(a) for a in m["atoms"]]
        self.cells = [(t["own"], t["shared"]) for t in tiles]
        self.names = {}
        self.allow = None
        if self.made:
            hold = set(self.made["hold"])
            atoms = {a for k in hold for a in tiles[k]["own"]}
            self.allow = torch.tensor([k in hold or not (set(t["own"]) | set(t["shared"])) & atoms for k, t in enumerate(tiles)])


def count(molecules, sizes):
    """How often every fragment occurs, and how often it is one bead, at the four levels of detail."""
    seen, used = [np.zeros(s) for s in sizes], [np.zeros(s) for s in sizes]
    for m in molecules:
        for level in range(4):
            np.add.at(seen[level], m.keys[level], 1)
            np.add.at(seen[level], m.others[level], 1)
            np.add.at(used[level], m.keys[level], m.used)
    return seen, used


def with_counts(m, counts, without=None):
    """The features of the tiles with the counts of other molecules (as tileFeatures in mapping.ts), and which tiles to try."""
    sizes = [len(c) for c in counts[0]]
    less = count(without, sizes) if without else None
    at = lambda which, level: counts[which][level][m.keys[level]] - (less[which][level][m.keys[level]] if less else 0)
    (w, e, f, s), (uw, ue, uf, us) = ([at(which, level) for level in range(4)] for which in (0, 1))
    shape = (us + 0.05) / (s + 1)
    fragment = (uf + shape) / (f + 1)
    near = (ue + fragment) / (e + 1)
    wide = (uw + near) / (w + 1)
    x = m.features.copy()
    for column, p in enumerate((wide, near, fragment, shape), 1):
        x[:, column] = np.log(p / (1 - p)) / LOG_ODDS
    for column, n in enumerate((w, e, f), 5):
        x[:, column] = n > 0
    return x, (us > 0) | m.small


class Batch:
    """Molecules side by side: one graph, one row of tiles, one graph of partial covers."""

    def __init__(self, molecules, seen):
        atoms = np.cumsum([0] + [len(m.x) for m in molecules])
        self.at = np.cumsum([0] + [len(m.features) for m in molecules])
        states = np.cumsum([0] + [m.states for m in molecules])
        self.molecules, self.tiles = molecules, int(self.at[-1])
        self.x = torch.cat([m.x for m in molecules])
        self.ends = torch.cat([m.ends + int(a) for m, a in zip(molecules, atoms)], 1)
        self.kinds = torch.cat([m.kinds for m in molecules])
        self.pools = [torch.cat([m.pools[k] + torch.tensor([[int(a)], [int(t)]]) for m, a, t in zip(molecules, atoms, self.at)], 1) for k in range(3)]
        self.features = torch.from_numpy(np.concatenate([x for x, _ in seen]))
        self.tried = torch.from_numpy(np.concatenate([k for _, k in seen]))
        edges = np.concatenate([m.covers + np.array([[s], [s], [t], [t]]) for m, s, t in zip(molecules, states, self.at)], 1)
        single = np.concatenate([m.covers[3] < 0 for m in molecules])
        edges[3][single] = self.tiles  # one more tile with the score 0
        self.edges = torch.from_numpy(edges)
        self.first, self.last, self.states = torch.from_numpy(states[:-1].copy()), torch.from_numpy(states[1:] - 1), int(states[-1])
        levels = np.concatenate([m.level for m in molecules])
        group = lambda of: [torch.from_numpy(np.flatnonzero(of == l)) for l in range(of.max() + 1)]
        self.forward, self.backward = group(levels[edges[1]])[1:], group(levels[edges[0]])[::-1]
        self.used = torch.from_numpy(np.concatenate([m.used for m in molecules]))

    def held(self):
        """Which tiles a cover may hold when the beads taken over from the published parents are kept."""
        return torch.cat([m.allow for m in self.molecules])

    def probabilities(self, score):
        """log of the sum over all covers of every molecule, and the probability of every tile."""
        a, b, tile, second = self.edges
        s = torch.cat([score.double(), torch.zeros(1, dtype=torch.float64)])
        weight = s[tile] + s[second]

        def sweep(start, groups, source, target):
            total = torch.full((self.states,), -math.inf, dtype=torch.float64)
            total[start] = 0
            for g in groups:
                x, to = total[source[g]] + weight[g], target[g]
                top = torch.full_like(total, -math.inf).scatter_reduce_(0, to, x, "amax")
                part = torch.zeros_like(total).index_add_(0, to, torch.exp(x - top[to]).nan_to_num(0))
                states = torch.unique(to)
                total[states] = top[states] + torch.log(part[states])
            return total

        ahead, behind = sweep(self.first, self.forward, a, b), sweep(self.last, self.backward, b, a)
        whole = ahead[self.last]
        of_edge = torch.searchsorted(self.last, a)
        p = torch.exp(ahead[a] + weight + behind[b] - whole[of_edge]).nan_to_num(0)
        return whole, torch.zeros(self.tiles + 1, dtype=torch.float64).index_add_(0, tile, p).index_add_(0, second, p)[:-1]


class Surprise(torch.autograd.Function):
    """-log of the probability of the published mappings, weighted; its slope is the probability of a tile minus one where it is published."""

    @staticmethod
    def forward(ctx, score, batch, weight):
        whole, p = batch.probabilities(score.detach())
        of = torch.repeat_interleave(weight, torch.from_numpy(np.diff(batch.at)))
        ctx.slope = (of * (p - batch.used)).float()
        return ((whole * weight).sum() - (score.detach().double() * batch.used * of).sum()).float()

    @staticmethod
    def backward(ctx, out):
        return out * ctx.slope, None, None


class Wish(torch.autograd.Function):
    """-log of the share of the covers that keep the beads taken over from the published parents, weighted."""

    @staticmethod
    def forward(ctx, score, batch, weight, allow):
        whole, p = batch.probabilities(score.detach())
        kept, q = batch.probabilities(torch.where(allow, score.detach(), torch.tensor(NEVER, dtype=score.dtype)))
        if not torch.isfinite(kept).all():
            raise ValueError(f"no mapping keeps the beads of {[m.id for m, ok in zip(batch.molecules, torch.isfinite(kept).tolist()) if not ok]}")
        of = torch.repeat_interleave(weight, torch.from_numpy(np.diff(batch.at)))
        ctx.slope = (of * (p - q)).float()
        return ((whole - kept) * weight).sum().float()

    @staticmethod
    def backward(ctx, out):
        return out * ctx.slope, None, None, None


class Network(torch.nn.Module):
    def __init__(self, inputs, kinds, features):
        super().__init__()
        self.p = torch.nn.ParameterDict()

        def layer(name, rows, columns, zero=False):
            bound = 0 if zero else 1 / math.sqrt(rows)
            self.p[f"{name}_w"] = torch.nn.Parameter(torch.empty(rows, columns).uniform_(-bound, bound))
            self.p[f"{name}_b"] = torch.nn.Parameter(torch.empty(1, columns).uniform_(-bound, bound))

        layer("in", inputs, HIDDEN)
        for l in range(LAYERS):
            layer(f"m{l}", 2 * HIDDEN + kinds, HIDDEN)
            layer(f"u{l}", 2 * HIDDEN, HIDDEN)
            self.p[f"n{l}_w"], self.p[f"n{l}_b"] = torch.nn.Parameter(torch.ones(1, HIDDEN)), torch.nn.Parameter(torch.zeros(1, HIDDEN))
        layer("r", 3 * HIDDEN + features, READ)
        layer("o", READ, 1, zero=True)
        self.p["lin"] = torch.nn.Parameter(torch.zeros(features, 1))

    def layer(self, name, x):
        return x @ self.p[f"{name}_w"] + self.p[f"{name}_b"]

    def forward(self, b):
        if PLAIN:
            return (b.features @ self.p["lin"])[:, 0].masked_fill(~b.tried, NEVER)
        drop = lambda x: F.dropout(x, DROPOUT, self.training)
        h = F.silu(self.layer("in", b.x))
        for l in range(LAYERS):
            sent = F.silu(self.layer(f"m{l}", torch.cat([h[b.ends[0]], h[b.ends[1]], b.kinds], 1)))
            sums = torch.zeros_like(h).index_add_(0, b.ends[1], sent)
            h = F.layer_norm(h + drop(F.silu(self.layer(f"u{l}", torch.cat([h, sums], 1)))), (HIDDEN,)) * self.p[f"n{l}_w"] + self.p[f"n{l}_b"]
        pooled = [torch.zeros(b.tiles, HIDDEN).index_add_(0, tile, h[atom]) / 2 for atom, tile in b.pools]
        score = self.layer("o", drop(F.silu(self.layer("r", torch.cat([*pooled, b.features], 1))))) + b.features @ self.p["lin"]
        return score[:, 0].masked_fill(~b.tried, NEVER)


def usable_made(made, molecules):
    """The made molecules that are small enough and come only from published molecules that are being trained on."""
    here = {m.at for m in molecules}
    return [m for m in made if len(m.x) <= MADE_ATOMS and m.covers.shape[1] <= MADE_EDGES and all(p in here for p in m.made["parents"])]


def train(molecules, data, seed, networks, made=()):
    """Networks trained on the molecules, and the counts that belong to them."""
    counts = count(molecules, data["keys"])
    family = defaultdict(list)
    for m in molecules:
        family[m.cluster].append(m)
    known = []
    for m in molecules:
        alone = with_counts(m, counts, [m])
        if not m.trainable or not alone[1][m.published].all():
            continue  # a mapping with a shape that no other molecule has is not among the covers
        # the tiles to try stay the same: a shape can be known from the cluster alone
        known.append((m, alone, (with_counts(m, counts, family[m.cluster])[0], alone[1])))
    wished = []
    if MADE and made:
        families = {m.at: m.cluster for m in molecules}
        for m in usable_made(made, molecules):
            clusters = {families[p] for p in m.made["parents"]}
            alone = with_counts(m, counts, [x for c in clusters for x in family[c]])
            m.cluster = min(clusters)
            wished.append((m, alone, alone))
    out = []
    for k in range(networks):
        torch.manual_seed(1000 * seed + k)
        random = np.random.default_rng(1000 * seed + k)
        net = Network(len(data["atomInputs"]), len(data["bondInputs"]), len(data["tileInputs"]))
        optimizer = torch.optim.AdamW(net.parameters(), lr=RATE, weight_decay=DECAY)
        plan = torch.optim.lr_scheduler.OneCycleLR(optimizer, RATE, total_steps=EPOCHS * STEPS)
        net.train()
        for _ in range(EPOCHS):
            # as many made molecules in an epoch as published ones
            for part, share in zip(np.array_split(random.permutation(len(known)), STEPS), np.array_split(random.permutation(len(wished))[: len(known)], STEPS)):
                chosen = [known[i] for i in part]
                batch = Batch([m for m, _, _ in chosen], [far if random.random() < WITHOUT_CLUSTER else near for _, near, far in chosen])
                weight = torch.tensor([len(family[m.cluster]) ** -BALANCE for m, _, _ in chosen], dtype=torch.float64)
                optimizer.zero_grad()
                loss = Surprise.apply(net(batch), batch, weight / weight.sum())
                if len(share):
                    extra = [wished[i] for i in share]
                    other = Batch([m for m, _, _ in extra], [near for _, near, _ in extra])
                    how_many = torch.full((len(extra),), 1 / len(extra), dtype=torch.float64)
                    loss = loss + MADE * Wish.apply(net(other), other, how_many, other.held())
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
                optimizer.step()
                plan.step()
        out.append(net.eval())
    return out, counts


def rounded(net):
    """Puts every weight on 255 steps, one factor per column, and returns the file form."""
    out = {}
    with torch.no_grad():
        for name, tensor in net.p.items():
            w = tensor.numpy().astype(np.float64)
            # a row of offsets has one number per column: its factor is that number, so it stays exact
            scale = np.maximum(np.abs(w).max(0), 1e-12) / 127
            whole = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
            scale = np.array([float(f"{x:.6g}") for x in scale])
            tensor.copy_(torch.from_numpy(whole * scale))
            out[name] = {"shape": list(w.shape), "scale": scale.tolist(), "bytes": base64.b64encode(whole.tobytes()).decode()}
    return out


def write(path, nets, data, molecules, made=()):
    """Writes the networks and what they were trained on: the published molecules, and the made-up ones that were used."""
    trained = {"molecules": len(molecules), "made": len(usable_made(made, molecules)) if MADE and made else 0}
    file = {"atomInputs": data["atomInputs"], "bondInputs": data["bondInputs"], "tileInputs": data["tileInputs"], "hidden": HIDDEN, "layers": LAYERS,
            "networks": [rounded(n) for n in nets], "trained": trained}
    Path(path).write_text(json.dumps(file, separators=(",", ":")) + "\n", encoding="utf8")
    return Path(path).stat().st_size / 1024


def answers(nets, counts, molecules):
    """The mean score of every tile of every molecule."""
    batch = Batch(molecules, [with_counts(m, counts) for m in molecules])
    with torch.no_grad():
        score = (sum(n(batch).double() for n in nets) / len(nets)).numpy()
    return [score[a:b] for a, b in zip(batch.at, batch.at[1:])]


def name_of(m, tiles):
    """The same for two mappings that the symmetry of the molecule turns into each other: colours of atoms and beads, refined."""
    key = tuple(sorted(tiles))
    if key not in m.names:
        n = len(m.near)
        near = [list(x) for x in m.near] + [[] for _ in range(2 * len(tiles))]
        colour = [hash(k) for k in m.kind] + [1, 2] * len(tiles)
        for k, t in enumerate(tiles):
            whole, half = n + 2 * k, n + 2 * k + 1
            for a, b in [(whole, half)] + [(a, whole) for a in m.cells[t][0]] + [(a, half) for a in m.cells[t][1]]:
                near[a].append(b)
                near[b].append(a)
        for _ in range(min(len(colour), 40)):
            colour = [hash((c, tuple(sorted(colour[j] for j in near[i])))) for i, c in enumerate(colour)]
        m.names[key] = tuple(sorted(colour))
    return m.names[key]


def place(m, score, listed=48):
    """The place of the published mapping among the most probable ones (0 is the first), or None when it is not listed."""
    best = [[] for _ in range(m.states)]
    best[0] = [(0.0, ())]
    for a, b, tile, second in m.covers.T.tolist():
        w = score[tile] + (score[second] if second >= 0 else 0)
        if w < NEVER / 2:
            continue
        more = (tile,) if second < 0 else (tile, second)
        best[b] = sorted(best[b] + [(v + w, t + more) for v, t in best[a]], key=lambda x: -x[0])[:listed]
    kinds = defaultdict(float)
    top = best[-1][0][0]
    for v, tiles in best[-1]:
        kinds[name_of(m, tiles)] += math.exp(v - top)
    order = sorted(kinds, key=lambda k: -kinds[k])
    wanted = name_of(m, m.published)
    return order.index(wanted) if wanted in kinds else None


def split(groups, seed, parts):
    """Parts of about equal size, the largest groups first; a group stays together."""
    random = np.random.default_rng(seed)
    members = defaultdict(list)
    for i, g in enumerate(groups):
        members[g].append(i)
    size, part = [0] * parts, [0] * len(groups)
    for g in sorted(members.values(), key=lambda g: (-len(g), random.random())):
        k = size.index(min(size))
        size[k] += len(g)
        for i in g:
            part[i] = k
    return part


def tried(nets, counts, molecules):
    return {m.id: place(m, s) for m, s in zip(molecules, answers(nets, counts, molecules))}


def choose(molecules, data, kind, k, folder, made=()):
    """One fifth is the test: choose the settings on the rest, train on the rest, and only then look at the test."""
    molecules = [m for m in molecules if m.trainable]
    of = Counter(m.cluster for m in molecules)
    groups = lambda ms: [m.cluster if kind == "similar" else i for i, m in enumerate(ms)]
    share = lambda places: sum(of[c] ** -0.5 for i, c in clusters.items() if places.get(i) == 0) / sum(of[c] ** -0.5 for i, c in clusters.items() if i in places)
    clusters = {m.id: m.cluster for m in molecules}
    part = split(groups(molecules), 2027, 5)
    rest, test = [m for m, p in zip(molecules, part) if p != k], [m for m, p in zip(molecules, part) if p == k]
    quarter = split(groups(rest), 7 + k, 4)
    usual, found = dict(globals()), {}
    for name, change in CHOICES.items():
        globals().update(change)
        places = {}
        for q in range(4):
            learn, check = [m for m, p in zip(rest, quarter) if p != q], [m for m, p in zip(rest, quarter) if p == q]
            nets, counts = train(learn, data, 100 + q, 2, made)
            places.update(tried(nets, counts, check))
        globals().update({c: usual[c] for c in change})
        found[name] = {"validation, % by cluster": round(100 * share(places), 1), "validation, molecules": sum(p == 0 for p in places.values()), "of": len(places)}
        print(f"{kind} {k}: {name}: {found[name]}", flush=True)
    best = max(found, key=lambda c: found[c]["validation, % by cluster"])
    places = {}
    for name in (SIMPLER, best):
        globals().update(CHOICES[name])
        nets, counts = train(rest, data, 50 + k, NETWORKS, made)
        for n in nets:
            rounded(n)
        places[name] = tried(nets, counts, test)
        globals().update({c: usual[c] for c in CHOICES[name]})
    Path(folder, f"{kind}-{k}.json").write_text(json.dumps({"kind": kind, "part": k, "training and validation": len(rest), "choices": found, "chosen": best, "test": {"weights alone": places[SIMPLER], "chosen": places[best]}}) + "\n", encoding="utf8")
    print(f"{kind} {k}: chose {best}", flush=True)


def sum_up(folder):
    """The results of --choose over the five parts: every molecule was a test molecule once."""
    out = {}
    for kind in ("random", "similar"):
        parts = [json.loads(Path(folder, f"{kind}-{k}.json").read_text(encoding="utf8")) for k in range(5)]
        weights, network = ({i: p for part in parts for i, p in part["test"][which].items()} for which in ("weights alone", "chosen"))
        first = lambda places: sum(p == 0 for p in places.values())
        share = lambda n: round(100 * n / len(network), 1)
        out[kind] = {"molecules": len(network), "network": share(first(network)), "weights": share(first(weights)),
                     "among the first three, network": share(sum(p is not None and p < 3 for p in network.values())),
                     "only the network": sum(network[i] == 0 and weights[i] != 0 for i in network), "only the weights": sum(network[i] != 0 and weights[i] == 0 for i in network),
                     "parts": [{"training and validation": part["training and validation"], "chosen": part["chosen"], "validation": {c: r["validation, % by cluster"] for c, r in part["choices"].items()},
                                "test": {"molecules": len(part["test"]["chosen"]), "network": first(part["test"]["chosen"]), "weights": first(part["test"]["weights alone"])}} for part in parts]}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mappings", help="written by scripts/export_mappings.ts")
    ap.add_argument("--out", required=True, help="the file of the network, or the folder for the results of the folds")
    ap.add_argument("--folds", choices=["random", "similar"], help="train without each fold in turn instead")
    ap.add_argument("--choose", choices=["random", "similar"], help="choose the settings on validation molecules and try them on test molecules instead")
    ap.add_argument("--sum-up", help="put the results of --choose in this folder together instead")
    ap.add_argument("--only", help="only these folds or parts, for example 0,1,2")
    ap.add_argument("--settings", help="for --choose: compare only these of CHOICES, for example \"all alike,with made molecules\"")
    ap.add_argument("--check", help="also write the scores of a few molecules, for src/lib/mapnet.test.ts")
    ap.add_argument("--checkpoint", help="also keep the exact weights of the network that ships in this file (.pt)")
    ap.add_argument("--threads", type=int, default=1)
    a = ap.parse_args()
    torch.set_num_threads(a.threads)
    if a.sum_up:
        result = sum_up(a.sum_up)
        Path(a.out).write_text(json.dumps(result, indent=1) + "\n", encoding="utf8")
        print({kind: {k: v for k, v in r.items() if k != "parts"} for kind, r in result.items()})
        return
    if a.settings:
        wanted = a.settings.split(",")
        missing = [c for c in wanted if c not in CHOICES]
        if missing:
            raise SystemExit(f"no such settings: {missing}; there are {list(CHOICES)}")
        CHOICES.clear()
        CHOICES.update({SIMPLER: USUAL[SIMPLER], **{c: USUAL[c] for c in wanted}})
    data = json.loads(Path(a.mappings).read_text(encoding="utf8"))
    all_of_them = [Molecule(m, len(data["atomInputs"]), len(data["bondInputs"]), len(data["tileInputs"])) for m in data["molecules"]]
    molecules = [m for m in all_of_them if not m.made]
    made = [m for m in all_of_them if m.made]
    if made:
        print(f"{len(made)} made molecules, {len(usable_made(made, molecules))} of them small enough to use", flush=True)
    started = time.time()
    if a.folds or a.choose:
        Path(a.out).mkdir(parents=True, exist_ok=True)
    wanted = [int(k) for k in a.only.split(",")] if a.only else range(5 if a.choose else 1 + max(m.fold["random"] for m in molecules))
    if a.choose:
        for k in wanted:
            choose(molecules, data, a.choose, k, a.out, made)
    elif a.folds:
        for k in wanted:
            learn = [m for m in molecules if m.fold[a.folds] != k]
            nets, _ = train(learn, data, k, NETWORKS, made)
            size = write(Path(a.out, f"{a.folds}-{k}-map.json"), nets, data, learn, made)
            print(f"{a.folds} {k}: trained on {len(learn)} molecules, {size:.0f} kB, {time.time() - started:.0f} s", flush=True)
    else:
        nets, counts = train(molecules, data, 1, NETWORKS, made)
        if a.checkpoint:
            torch.save({"weights": [{n: t.detach().clone() for n, t in net.p.items()} for net in nets],
                        "settings": {"hidden": HIDDEN, "layers": LAYERS, "read": READ, "epochs": EPOCHS, "steps": STEPS, "rate": RATE, "decay": DECAY, "dropout": DROPOUT, "without cluster": WITHOUT_CLUSTER, "balance": BALANCE, "made": MADE},
                        "atomInputs": data["atomInputs"], "bondInputs": data["bondInputs"], "tileInputs": data["tileInputs"], "trained": {"molecules": len(molecules)}}, a.checkpoint)
        size = write(a.out, nets, data, molecules, made)
        places = tried(nets, counts, [m for m in molecules if m.trainable])
        print(f"{a.out}: {size:.0f} kB, trained on {len(molecules)} molecules, gives {sum(p == 0 for p in places.values())} of {len(places)} their published mapping, {time.time() - started:.0f} s")
        if a.check:
            some = [m for m in molecules if m.trainable][:: len(molecules) // 12]
            rows = [{"id": m.id, "scores": [[sorted(own + shared), shared, round(float(x), 5)] for (own, shared), x in list(zip(m.cells, s))[:: max(1, len(s) // 12)] if x > NEVER / 2]} for m, s in zip(some, answers(nets, counts, some))]
            Path(a.check).write_text(json.dumps(rows, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
