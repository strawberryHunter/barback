#!/usr/bin/env python3
"""
Makes new molecules out of the published ones, to try Barback on chemistry that nobody has modelled.

  npx vite-node scripts/export_graphs.ts -- graphs.json
  python scripts/make_molecules.py graphs.json --count 3000 --out made.json [--sdf folder --shapes 600]

Needs RDKit. Three ways, as often as each still gives new molecules: two molecules are cut at a single bond outside
rings and joined crosswise; a hydrogen on carbon is replaced by a common group; a CH of an aromatic ring becomes N.
What was made can be a parent again, so a molecule can be several steps from the published ones. A new molecule has
4 to 36 heavy atoms, groups that fall apart in water are left out, and it is none of the published ones. Every
molecule keeps the numbers in graphs.json of every published molecule it comes from, so that what comes from a test
molecule can be kept out of a training, and for every atom where it comes from, so that the beads of the published
model that the change does not touch can be used (scripts/export_mappings.ts).
There is no published model of these molecules: they show whether the program holds, not whether it is right.
--sdf also writes one file with hydrogens and a 3D shape for each of the first --shapes molecules.
"""
import argparse
import json
import random
from pathlib import Path

from rdkit import Chem, RDLogger
from rdkit.Chem import AllChem

SMALLEST, LARGEST = 4, 36
ORDERS = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}
GROUPS = ["C", "CC", "C(C)C", "F", "Cl", "Br", "O", "OC", "N", "N(C)C", "C#N", "C(F)(F)F", "C(=O)[O-]", "C(=O)N", "C(=O)OC", "C(C)=O", "S", "SC", "S(C)(=O)=O", "[NH3+]", "c1ccccc1", "C1CCCCC1", "CO", "OC(C)=O"]
# bonds between two hetero atoms that the published molecules do not have as a rule, and groups that water takes apart
NEVER = [Chem.MolFromSmarts(s) for s in ("[O,S;X2;!$(OP);!$(OS)]-[O,S;X2;!$(OP);!$(OS)]", "[NX3,NX4;!$(N=*)]-[NX3,NX4,OX2,SX2;!$(N=*)]", "[CX4;!R]([OX2H,NX3,F,Cl,Br])[OX2H]", "[F,Cl,Br,I]-[!#6]", "[OX2H]-[CX3]=[CX3;!a]", "P-[#6,N]", "[CX3](=O)[F,Cl,Br]", "C=C=*")]


def molecule(graph, number=None):
    """The RDKit molecule of {atoms: [[element, hydrogens, charge]], bonds: [[a, b, order]]}; `number` marks where every atom comes from."""
    w = Chem.RWMol()
    for element, hydrogens, charge in graph["atoms"]:
        a = Chem.Atom(element)
        a.SetFormalCharge(charge)
        a.SetNumExplicitHs(hydrogens)
        a.SetNoImplicit(True)
        w.AddAtom(a)
    for a, b, order in graph["bonds"]:
        w.AddBond(a, b, ORDERS[order])
    Chem.SanitizeMol(w)
    if number is not None:
        for i, a in enumerate(w.GetAtoms()):
            a.SetIntProp("of", number)
            a.SetIntProp("at", i)
    return w


def graph(m):
    k = Chem.Mol(m)
    Chem.Kekulize(k, clearAromaticFlags=True)
    where = lambda a: [a.GetIntProp("of"), a.GetIntProp("at")] if a.HasProp("of") else None
    return {"atoms": [[a.GetSymbol(), a.GetTotalNumHs(), a.GetFormalCharge()] for a in k.GetAtoms()],
            "bonds": [[b.GetBeginAtomIdx(), b.GetEndAtomIdx(), int(b.GetBondTypeAsDouble())] for b in k.GetBonds()],
            "from": [where(a) for a in k.GetAtoms()]}


def halves(m, pick):
    """Both sides of a single bond outside rings between two atoms that have other neighbours, each with an open end."""
    bonds = [b.GetIdx() for b in m.GetBonds() if b.GetBondType() == Chem.BondType.SINGLE and not b.IsInRing() and min(b.GetBeginAtom().GetDegree(), b.GetEndAtom().GetDegree()) > 1]
    if not bonds:
        return []
    return list(Chem.GetMolFrags(Chem.FragmentOnBonds(m, [pick.choice(bonds)], dummyLabels=[(0, 0)]), asMols=True))


def joined(a, b):
    """Two halves joined at their open ends."""
    w = Chem.RWMol(Chem.CombineMols(a, b))
    ends = [x for x in w.GetAtoms() if x.GetAtomicNum() == 0]
    w.AddBond(ends[0].GetNeighbors()[0].GetIdx(), ends[1].GetNeighbors()[0].GetIdx(), Chem.BondType.SINGLE)
    for i in sorted((x.GetIdx() for x in ends), reverse=True):
        w.RemoveAtom(i)
    return w


def make(how, parents, pick):
    """One new molecule from the parents, or None when this way does not apply to them."""
    a = parents[0]
    if how == "joined":
        x, y = halves(a, pick), halves(parents[1], pick)
        return joined(pick.choice(x), pick.choice(y)) if x and y else None
    w = Chem.RWMol(a)
    if how == "substituted":
        at = [x.GetIdx() for x in a.GetAtoms() if x.GetSymbol() == "C" and x.GetTotalNumHs()]
        if not at:
            return None
        group = Chem.MolFromSmiles(pick.choice(GROUPS))
        w = Chem.RWMol(Chem.CombineMols(a, group))
        i = pick.choice(at)
        w.AddBond(i, a.GetNumAtoms(), Chem.BondType.SINGLE)
        for x in (w.GetAtomWithIdx(i), w.GetAtomWithIdx(a.GetNumAtoms())):
            if x.GetNumExplicitHs():
                x.SetNumExplicitHs(x.GetNumExplicitHs() - 1)
        return w
    at = [x.GetIdx() for x in a.GetAtoms() if x.GetSymbol() == "C" and x.GetIsAromatic() and x.GetTotalNumHs() == 1]
    if not at:
        return None
    x = w.GetAtomWithIdx(pick.choice(at))
    x.SetAtomicNum(7)
    x.SetNumExplicitHs(0)
    return w


def sound(m):
    return SMALLEST <= m.GetNumHeavyAtoms() <= LARGEST and not any(a.GetNumRadicalElectrons() or a.GetAtomicNum() == 0 for a in m.GetAtoms()) and not any(m.HasSubstructMatch(p) for p in NEVER)


WAYS = ("joined", "substituted", "aza")


def many(graphs, count, seed, again=0.5):
    """`count` different new molecules: [(how, the published molecules it comes from, molecule)]."""
    pick = random.Random(seed)
    published = [molecule(g, i) for i, g in enumerate(graphs)]
    known = {Chem.MolToSmiles(m) for m in published}
    of = {}
    for i, g in enumerate(graphs):
        of.setdefault(g["cluster"], []).append(i)
    groups = list(of.values())
    out, made, left = [], [], 0
    # a way that stops giving new molecules is tried less often; one that gives none at all is dropped
    failed = {how: 0 for how in WAYS}
    while len(out) < count:
        ways = [how for how in WAYS if failed[how] < 2000]
        if not ways:
            raise RuntimeError(f"only {len(out)} of {count} molecules: no way gives a new one any more")
        how = ways[(len(out) + left) % len(ways)]
        left += 1
        # a family of similar molecules is drawn as often as a single one; what was made can be a parent again
        take = lambda: (made[pick.randrange(len(made))] if made and how != "joined" and pick.random() < again
                        else (lambda i: ([i], published[i]))(pick.choice(pick.choice(groups))))
        from_, parents = zip(*[take() for _ in range(2 if how == "joined" else 1)])
        new = make(how, list(parents), pick)
        if new is None or Chem.SanitizeMol(new, catchErrors=True) != Chem.SanitizeFlags.SANITIZE_NONE:
            failed[how] += 1
            continue
        smiles = Chem.MolToSmiles(new, isomericSmiles=False)
        if smiles in known or not sound(new):
            failed[how] += 1
            continue
        failed[how] = 0
        known.add(smiles)
        ids = sorted({i for f in from_ for i in f})
        made.append((ids, Chem.Mol(new)))
        out.append((how, ids, new))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("graphs", help="written by scripts/export_graphs.ts")
    ap.add_argument("--count", type=int, default=3000)
    ap.add_argument("--seed", type=int, default=2027)
    ap.add_argument("--out", required=True)
    ap.add_argument("--sdf", help="a folder for structure files")
    ap.add_argument("--shapes", type=int, default=600)
    a = ap.parse_args()
    RDLogger.DisableLog("rdApp.*")
    made = many(json.loads(Path(a.graphs).read_text(encoding="utf8")), a.count, a.seed)
    Path(a.out).write_text(json.dumps([{"id": f"made{k:04d}", "how": how, "parents": ids, "smiles": Chem.MolToSmiles(m), **graph(m)} for k, (how, ids, m) in enumerate(made)], separators=(",", ":")) + "\n", encoding="utf8")
    kept = sum(sum(x is not None for x in graph(m)["from"]) for *_, m in made)
    print(f"{a.out}: {len(made)} new molecules, {min(m.GetNumHeavyAtoms() for *_, m in made)} to {max(m.GetNumHeavyAtoms() for *_, m in made)} heavy atoms, "
          f"{kept} of {sum(m.GetNumHeavyAtoms() for *_, m in made)} atoms come from a published molecule")
    if a.sdf:
        folder = Path(a.sdf)
        folder.mkdir(parents=True, exist_ok=True)
        flat = []
        for k, (_, _, m) in enumerate(made[: a.shapes]):
            h = Chem.AddHs(m)
            if AllChem.EmbedMolecule(h, randomSeed=a.seed) != 0:
                flat.append(f"made{k:04d}")
                continue
            h.SetProp("_Name", f"made{k:04d}")
            Chem.MolToMolFile(h, str(folder / f"made{k:04d}.sdf"))
        print(f"{a.sdf}: {min(a.shapes, len(made)) - len(flat)} structure files; no shape found for {len(flat)}: {' '.join(flat)}")


if __name__ == "__main__":
    main()
