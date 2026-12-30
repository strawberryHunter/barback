"""Runs Backward with its own relaxation on the test molecules of the way back, as the second of three steps:

  npx vite-node scripts/compare_backward.ts -- export <work>
  python scripts/run_backward.py <validation/backmap/molecules> <work> <Backward folder> <gmx> [molecule ...]
  npx vite-node scripts/compare_backward.ts -- read <work>

Backward (https://github.com/Tsjerk/Backward, GPL-2) is run as it is published: backward.py and initram.sh with
their defaults, from a copy in <work>/tool that also holds the maps written by the first step. Nothing of it is in
this repository. initram.sh needs a topology of the atoms: OpenFF Sage 2.1.0 (unconstrained, because initram.sh sets
the constraints itself) with AM1-BCC charges from the NAGL model, and position restraints of 1000 kJ mol-1 nm-2 on the
heavy atoms for its -DPOSRES, as pdb2gmx writes them. Needs Python with RDKit, the OpenFF toolkit, Interchange and
NAGL. Lengths in the files are nm.
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time

import numpy as np
from openff.interchange import Interchange
from openff.toolkit import ForceField, Molecule
from openff.toolkit.utils.nagl_wrapper import NAGLToolkitWrapper
from openff.units import unit
from rdkit import Chem

FORCE_FIELD = "openff_unconstrained-2.1.0.offxml"
CHARGES = "openff-gnn-am1bcc-0.1.0-rc.3.pt"
TARGET = "amber"  # Backward takes only names it knows; this is its name for all-atom models
BOX = 20.0  # nm, as the first step writes the beads
RESTRAINT = 1000  # kJ mol-1 nm-2
TRIES = 3


def rdkit_molecule(data):
    """The molecule with its atoms in the order of the test file: from its SMILES, or from its bonds for a saturated hydrocarbon."""
    mol = Chem.AddHs(Chem.MolFromSmiles(data["smiles"]))
    same = [a.GetSymbol() for a in mol.GetAtoms()] == data["elements"] and sorted(
        tuple(sorted((b.GetBeginAtomIdx(), b.GetEndAtomIdx()))) for b in mol.GetBonds()
    ) == sorted(tuple(sorted(b)) for b in data["bonds"])
    if same:
        return mol
    # another order than the SMILES gives (polypropylene): only single bonds say everything, so only C and H with full valence
    degree = [0] * len(data["elements"])
    for a, b in data["bonds"]:
        degree[a] += 1
        degree[b] += 1
    for element, bonds in zip(data["elements"], degree):
        if (element, bonds) not in (("C", 4), ("H", 1)):
            raise SystemExit(f"{data['name']}: its atoms are not in the order of its SMILES and it is no saturated hydrocarbon ({element} with {bonds} bonds)")
    built = Chem.RWMol()
    for element in data["elements"]:
        built.AddAtom(Chem.Atom(element))
    for a, b in data["bonds"]:
        built.AddBond(a, b, Chem.BondType.SINGLE)
    mol = built.GetMol()
    Chem.SanitizeMol(mol)
    return mol


def topology(data, code, folder):
    """Writes <folder>/topol.top for one molecule called `code`, with restraints on its heavy atoms under POSRES."""
    count = len(data["elements"])
    shape = np.array(data["shapes"][0]).reshape(count, 3)
    mol = Molecule.from_rdkit(rdkit_molecule(data), allow_undefined_stereo=True, hydrogens_are_explicit=True)
    if mol.n_atoms != count:
        raise SystemExit(f"{data['name']}: {mol.n_atoms} atoms for OpenFF, {count} in the test file")
    mol.name = code
    for i, atom in enumerate(mol.atoms):
        atom.name = f"{data['elements'][i]}{i + 1}"
        atom.metadata["residue_name"] = code
        atom.metadata["residue_number"] = "1"
    mol.add_conformer(shape * unit.nanometer)
    mol.assign_partial_charges(CHARGES, toolkit_registry=NAGLToolkitWrapper())
    top = mol.to_topology()
    top.box_vectors = np.diag([BOX, BOX, BOX]) * unit.nanometer
    out = Interchange.from_smirnoff(ForceField(FORCE_FIELD), top, charge_from_molecules=[mol])
    out.to_top(str(folder / "raw.top"))
    text = (folder / "raw.top").read_text()
    if text.count("[ system ]") != 1:
        raise SystemExit(f"{data['name']}: the topology has {text.count('[ system ]')} [ system ] sections, one was expected")
    heavy = [i + 1 for i, element in enumerate(data["elements"]) if element != "H"]
    rows = "\n".join(f"{i:6d} 1 {RESTRAINT} {RESTRAINT} {RESTRAINT}" for i in heavy)
    block = f"#ifdef POSRES\n[ position_restraints ]\n; heavy atoms, kJ mol-1 nm-2\n{rows}\n#endif\n\n"
    (folder / "topol.top").write_text(text.replace("[ system ]", block + "[ system ]"))
    (folder / "raw.top").unlink()
    print(f"{data['name']}: topology of {count} atoms, {len(heavy)} heavy, net charge {float(mol.total_charge.m):+.0f} e", flush=True)


def main():
    if len(sys.argv) < 5:
        raise SystemExit(__doc__)
    molecules, work, source = (pathlib.Path(p).resolve() for p in sys.argv[1:4])
    gmx = shutil.which(sys.argv[4]) or sys.argv[4]
    if not pathlib.Path(gmx).exists():
        raise SystemExit(f"no GROMACS at {sys.argv[4]}")
    names = sys.argv[5:] or sorted(p.stem for p in molecules.glob("*.json"))
    tool = work / "tool"
    if not tool.exists():
        shutil.copytree(source, tool, ignore=shutil.ignore_patterns(".git"))
    for name in names:
        for mapping in (work / name).glob(f"*.{TARGET}.map"):
            shutil.copy(mapping, tool / "Mapping" / mapping.name)
    env = dict(os.environ, PATH=f"{pathlib.Path(gmx).parent}{os.pathsep}{os.environ['PATH']}", GMX_MAXBACKUP="-1")
    version = subprocess.run(["git", "-C", str(source), "log", "-1", "--format=%h of %ad", "--date=short"], capture_output=True, text=True, check=True).stdout.strip()
    banner = subprocess.run([gmx, "--version"], capture_output=True, text=True, check=True).stdout
    gromacs = next(line.split(":", 1)[1].strip() for line in banner.splitlines() if line.startswith("GROMACS version"))
    record = work / "run.json"
    before = json.loads(record.read_text()) if record.exists() else {}
    seconds, retries = before.get("seconds", {}), before.get("retries", {})
    for name in names:
        data = json.loads((molecules / f"{name}.json").read_text())
        code = (work / name / "code.txt").read_text().strip()
        topology(data, code, work / name)
        shapes = sorted((work / name).glob("shape*"), key=lambda p: int(p.name[5:]))
        took, finished, again = 0.0, 0, 0
        for folder in shapes:
            # Backward starts from a random kick, so a run that fails is tried again, as a person would: at most TRIES times
            for attempt in range(TRIES):
                for old in folder.iterdir():
                    if old.name != "cg.gro":
                        old.unlink()
                start = time.time()
                # -keep: the structure before the relaxation is read by the third step too; -np only sets the threads
                run = subprocess.run(
                    ["bash", str(tool / "initram.sh"), "-f", "cg.gro", "-o", "aa.gro", "-to", TARGET, "-p", "../topol.top", "-keep", "-np", "3"],
                    cwd=folder, env=env, capture_output=True, text=True, timeout=900,
                )
                (folder / "initram.log").write_text(run.stdout + "\n--- stderr ---\n" + run.stderr)
                if run.returncode == 0 and (folder / "aa.gro").exists():
                    break
                print(f"{name} {folder.name}, try {attempt + 1}: Backward or its relaxation stopped (exit {run.returncode}); see {folder / 'initram.log'}", flush=True)
            else:
                continue
            took += time.time() - start
            finished += 1
            again += attempt
            shutil.copy(folder / "0-backward.gro", folder / "backward.gro")
            for left in folder.iterdir():
                if left.name not in ("cg.gro", "aa.gro", "backward.gro", "initram.log"):
                    left.unlink()
        retries[name] = again
        if finished:
            seconds[name] = took / finished
        print(f"{name}: {finished} of {len(shapes)} shapes came back, {again} further tries" + (f", {took / finished:.1f} s each" if finished else ""), flush=True)
        record.write_text(json.dumps({
            "tool": "Backward",
            "version": version,
            "relaxation": "initram.sh with its defaults: 500 steps of steepest descent twice (the first is meant for bonded terms only, but with GROMACS 5 or later the script no longer switches the others off), then 500 steps of molecular dynamics at each of 0.2, 0.5, 1 and 2 fs with position restraints",
            "forcefield": f"OpenFF Sage 2.1.0 ({FORCE_FIELD}), AM1-BCC charges from NAGL ({CHARGES}); position restraints of {RESTRAINT} kJ mol-1 nm-2 on heavy atoms",
            "gromacs": gromacs,
            "seconds": seconds,
            "retries": retries,
            "tries": TRIES,
        }, indent=1) + "\n")


if __name__ == "__main__":
    main()
