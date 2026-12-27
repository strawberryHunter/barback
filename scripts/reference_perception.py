#!/usr/bin/env python3
"""
Reference for src/lib/perceive.test.ts: what RDKit says about the molecules of src/data/library.json.

For every molecule whose SMILES has the same elements and hydrogens as its graph: one token per heavy atom
(element, hydrogens, formal charge, a = aromatic, r = in a ring of up to 8 atoms), sorted.

  python scripts/reference_perception.py src/data/library.json src/lib/__fixtures__/rdkit-perception.json
"""
import json
import sys
from collections import Counter

from rdkit import Chem, RDLogger
from rdkit import rdBase


def tokens(mol):
    out = []
    for a in mol.GetAtoms():
        small = any(a.IsInRingSize(n) for n in range(3, 9))
        out.append(f"{a.GetSymbol()}{a.GetTotalNumHs()}{a.GetFormalCharge():+d}{'a' if a.GetIsAromatic() else ''}{'r' if small else ''}")
    return sorted(out)


def main(library, out):
    RDLogger.DisableLog("rdApp.*")
    ref, left_out = {}, []
    for m in json.load(open(library))["molecules"]:
        rd = Chem.MolFromSmiles(m["smiles"]) if m["smiles"] else None
        if rd is None or Counter((a.GetSymbol(), a.GetTotalNumHs()) for a in rd.GetAtoms()) != Counter((e, h) for e, h in m["atoms"]):
            left_out.append(f"{m['src']}:{m['id']}")
            continue
        ref[f"{m['src']}:{m['id']}"] = " ".join(tokens(rd))
    json.dump({"rdkit": rdBase.rdkitVersion, "atoms": ref, "leftOut": left_out}, open(out, "w"), indent=0)
    print(f"{len(ref)} molecules, left out because the SMILES has other hydrogens than the graph: {len(left_out)}: {' '.join(left_out)}")


if __name__ == "__main__":
    main(*sys.argv[1:])
