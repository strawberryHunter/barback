"""Makes the test molecules with RDKit: python validation/make-molecules.py [shapes] [folder for .sdf files]

Every molecule comes in several shapes. The first one is the structure a person would bring; the others are what has to
come out again from their beads. Lengths in the .json files are nm.

The maps of the small molecules were written by Barback from the .sdf files. Polypropylene has one residue per unit and
one bead per residue, and its map is written here.
"""
import json
import pathlib
import sys

from rdkit import Chem
from rdkit.Chem import AllChem

FOLDER = pathlib.Path(__file__).parent / "molecules"


def hand(letter):
    return "@" if letter == "r" else "@@"


def polypropylene(hands):
    """-CH2-CH(CH3)- with one hand per unit, one residue per unit, the atoms of a residue in a row"""
    count = len(hands)
    mol = Chem.AddHs(Chem.MolFromSmiles("C" + "".join(f"C[C{hand(h)}H](C)" for h in hands) + "CC"))
    label = {0: (1, "CS"), 1 + 3 * count: (count, "CT1"), 2 + 3 * count: (count, "CT2")}
    for unit in range(count):
        for k, name in enumerate(["C1", "C2", "C3"]):
            label[1 + 3 * unit + k] = (unit + 1, name)
    hydrogens = {}
    for atom in mol.GetAtoms():
        if atom.GetSymbol() != "H":
            continue
        carbon = atom.GetNeighbors()[0].GetIdx()
        hydrogens[carbon] = hydrogens.get(carbon, 0) + 1
        residue, name = label[carbon]
        label[atom.GetIdx()] = (residue, f"H{name[1:]}{hydrogens[carbon]}")
    order = sorted(range(mol.GetNumAtoms()), key=lambda i: (label[i][0], mol.GetAtomWithIdx(i).GetSymbol() == "H", i))
    names = [[label[i][1], "PRP", label[i][0]] for i in order]
    unit = ["C1", "C2", "C3", "H11", "H12", "H21", "H31", "H32", "H33"]
    rows = "\n".join(f"{k + 1:5d} {name:<4s} B" for k, name in enumerate(unit))
    bead_map = f"; polypropylene: every unit is one bead\n[ molecule ]\nPRP\n\n[ martini ]\nB\n\n[ atoms ]\n{rows}\n"
    return Chem.RenumberAtoms(mol, order), names, bead_map


def vinyl(hands, side):
    return "C" + "".join(f"C[C{hand(h)}H]({side})" for h in hands) + "C"


MOLECULES = {
    "polypropylene24": polypropylene("rssrsssrrrssrsrssrrrsrss"),
    "polystyrene8": vinyl("rssrsssr", "c1ccccc1"),
    "polyhydroxybutyrate6": "CC(=O)O" + "".join("[C@@H](C)CC(=O)O" for _ in range(6)) + "C",
    "ibuprofen": "CC(C)Cc1ccc(cc1)[C@H](C)C(=O)O",
    "cholesterol": "C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C",
    "sucrose": "C([C@@H]1[C@H]([C@@H]([C@H]([C@H](O1)O[C@]2([C@H]([C@@H]([C@H](O2)CO)O)O)CO)O)O)O)O",
    "oleate": "CCCCCCCC/C=C\\CCCCCCCC(=O)OC",
    "peptide": "CC(=O)N[C@@H](C)C(=O)N[C@@H](CC(C)C)C(=O)N[C@@H](Cc1ccccc1)C(=O)N[C@@H](CO)C(=O)N[C@@H](CCCCN)C(=O)NC",
}


def make(name, recipe, shapes, sdf):
    mol, names, bead_map = recipe if isinstance(recipe, tuple) else (Chem.AddHs(Chem.MolFromSmiles(recipe)), None, None)
    ids = list(AllChem.EmbedMultipleConfs(mol, shapes, randomSeed=7, useRandomCoords=True))
    if len(ids) != shapes:
        raise SystemExit(f"{name}: {len(ids)} shapes instead of {shapes}")
    AllChem.MMFFOptimizeMoleculeConfs(mol, maxIters=500)
    data = {
        "name": name,
        # The atoms are in the order of this line once hydrogens are added; polypropylene has its own order
        "smiles": recipe if isinstance(recipe, str) else Chem.MolToSmiles(Chem.RemoveHs(mol)),
        "elements": [a.GetSymbol() for a in mol.GetAtoms()],
        "bonds": [[b.GetBeginAtomIdx(), b.GetEndAtomIdx()] for b in mol.GetBonds()],
        "stereocentres": len(Chem.FindMolChiralCenters(mol, useLegacyImplementation=False)),
        "shapes": [[round(v / 10, 4) for p in mol.GetConformer(i).GetPositions() for v in p] for i in ids],
    }
    if names:
        data["names"] = names
        (FOLDER / f"{name}.map").write_text(bead_map)
    (FOLDER / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
    if sdf and not names:
        mol.SetProp("_Name", name)
        with Chem.SDWriter(str(pathlib.Path(sdf) / f"{name}.sdf")) as out:
            out.write(mol, confId=ids[0])
    print(name, mol.GetNumAtoms(), "atoms,", data["stereocentres"], "stereocentres,", shapes, "shapes")


if __name__ == "__main__":
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 11
    for name, recipe in MOLECULES.items():
        make(name, recipe, count, sys.argv[2] if len(sys.argv) > 2 else None)
