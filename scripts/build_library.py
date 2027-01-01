#!/usr/bin/env python3
"""
Builds src/data/library.json: published Martini 3 models as heavy-atom graphs with their beads.

Sources (all Apache-2.0), given as local clones or files:
  sm   Martini-Force-Field-Initiative/M3-Small-Molecules  atomistic itp + pdb, .ndx, CG itp
  met  Martini-Force-Field-Initiative/M3-Metabolome       CGsmiles strings of misc/database.csv
  sol  marrink-lab/martini-forcefields                    bead types of martini_v3.0.0_solvents_v1.itp; the atoms
                                                          of the beads are assigned in chains.tsv
  lip  Martini-Force-Field-Initiative/M3_Ionizable_Lipids fragments (.ndx, pdb, CG itp) and whole lipids (.ndx with
                                                          atom names, CHARMM itp, CG itp)
  ste  Martini-Force-Field-Initiative/M3-Steroid-Hormones .ndx, averaged pdb, CG itp; the SMILES are in steroids.tsv
  aa   marrink-lab/vermouth-martinize                     the amino acids of martinize2 (.map, .ff), each written as
                                                          the middle residue of a tripeptide with charged glycine ends

A molecule is written as
  atoms  [element, number of hydrogens]                    heavy atoms only
  bonds  [i, j]                                            0-based, no bond orders
  beads  [bead type, [heavy atoms], {"w0": [...], "h0": [...]}]
         An atom listed in two beads is shared: half its weight goes to each and its hydrogens are left out.
         Any other atom counts once, together with its hydrogens. Exceptions: w0 = atoms that belong to the
         bead but have no weight in its position, h0 = atoms whose hydrogens have none.
         A bead without atoms is a virtual site: c = the beads (0-based) whose centre it marks.
         v = 1 marks a bead with atoms that the published topology writes as a virtual site.

For "sm" the mapping is read from the .ndx file, where an atom number written twice counts twice (this
is how the published mappings weight atoms: own atoms 2, atoms shared by two beads 1). The bead types are
those of the optimised ("opt") model, the one published in martini_v3.0.0_small_molecules_v1.itp. Two checks
are printed and change nothing: the distances between the weighted centres of the mapped atoms (hydrogens
included) against the lengths of the "cog" model (or of "opt" where there is no "cog" one; published lengths
can be adjusted on purpose), and bead types that cannot describe the atoms they are given (type_conflict).

  python scripts/build_library.py --sm M3-Small-Molecules --met M3-Metabolome --ff martini-forcefields --lip M3_Ionizable_Lipids --ste M3-Steroid-Hormones --aa vermouth-martinize --out src/data/library.json
"""
import argparse
import csv
import itertools
import json
import logging
import math
import re
import subprocess
from pathlib import Path

ELEMENT_BY_MASS = {1: "H", 12: "C", 14: "N", 16: "O", 19: "F", 31: "P", 32: "S", 35: "Cl", 80: "Br", 127: "I"}


def element_of(mass):
    el = ELEMENT_BY_MASS.get(round(mass))
    if el is None:
        raise ValueError(f"no element for mass {mass}")
    return el


def readable(name):
    """A published name as a chemist writes it. The tables have underscores for blanks, lost the comma of 1,6- and 5,10-, and are free with capitals."""
    name = " ".join(name.replace("_", " ").split())
    name = re.sub(r"\b16-bis", "1,6-bis", re.sub(r"^510-", "5,10-", name))
    name = re.sub(r"(?<![A-Za-z])[A-Z](?=[a-z]{3})", lambda m: m[0].lower(), name)  # L-Alanine, Adenine
    name = re.sub(r"\bD(?=[AGCTU][MDT]P\b)", "d", name)  # DATP is dATP
    for lost, kept in (("n,n-", "N,N-"), ("n-boc", "N-Boc"), ("n-dmbi", "N-DMBI"), ("teg-dmbi", "TEG-DMBI"), ("-1h-", "-1H-")):
        name = name.replace(lost, kept)
    return name


def sections(path):
    """Yields (section, fields) of an itp / map file; preprocessor lines are skipped, comments cut."""
    name = None
    for raw in Path(path).read_text(encoding="utf8", errors="replace").splitlines():
        line = raw.split(";")[0].strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^\[\s*(\S+)\s*\]", line)
        if m:
            name = m.group(1).lower()
            continue
        yield name, line.split()


def read_aa_itp(path):
    atoms, bonds = [], []
    for sec, f in sections(path):
        if sec == "atoms":
            atoms.append((f[4], element_of(float(f[7]))))
        elif sec == "bonds":
            bonds.append((int(f[0]) - 1, int(f[1]) - 1))
    if not atoms or not bonds:
        raise ValueError(f"{path}: {len(atoms)} atoms, {len(bonds)} bonds")
    return atoms, bonds


def read_ndx(path):
    """[(group name, {0-based atom: how often it is listed})] in file order."""
    groups = []
    for line in Path(path).read_text().splitlines():
        m = re.match(r"^\s*\[\s*(\S+)\s*\]", line)
        if m:
            groups.append((m.group(1), {}))
        else:
            for x in line.split():
                g = groups[-1][1]
                g[int(x) - 1] = g.get(int(x) - 1, 0) + 1
    return groups


def read_cg_itp(path):
    beads, dist = [], {}
    for sec, f in sections(path):
        if sec == "atoms":
            beads.append((f[4], f[1]))
        elif sec in ("bonds", "constraints"):
            dist[(int(f[0]) - 1, int(f[1]) - 1)] = float(f[3])
    return beads, dist


def mark_sites(beads, path):
    """Adds v = 1 to the beads with atoms that the topology builds from other beads instead of giving them a mass."""
    for k in sorted({int(f[0]) - 1 for sec, f in sections(path) if sec and sec.startswith("virtual_sites")}):
        if beads[k][1]:
            beads[k][2:] = [{**(beads[k][2] if len(beads[k]) > 2 else {}), "v": 1}]


def read_pdb(path):
    xyz = []
    for line in Path(path).read_text().splitlines():
        if line.startswith(("ATOM", "HETATM")):
            xyz.append(tuple(float(line[a:b]) for a, b in ((30, 38), (38, 46), (46, 54))))
    return xyz


def heavy_graph(elements, bonds):
    """Heavy atoms with their hydrogen counts; returns atoms, bonds, old->new index, parent of each H."""
    new, atoms = {}, []
    for i, el in enumerate(elements):
        if el != "H":
            new[i] = len(atoms)
            atoms.append([el, 0])
    heavy, parent = [], {}
    for i, j in bonds:
        hi, hj = elements[i] == "H", elements[j] == "H"
        if hi and hj:
            raise ValueError("H-H bond")
        if hi or hj:
            h, a = (i, j) if hi else (j, i)
            if h in parent:
                raise ValueError(f"hydrogen {h} with two bonds")
            parent[h] = a
            atoms[new[a]][1] += 1
        else:
            heavy.append(sorted((new[i], new[j])))
    if len(parent) != sum(el == "H" for el in elements):
        raise ValueError("hydrogen without a bond")
    return atoms, sorted(heavy), new, parent


def length_error(cog, dist):
    """RMS difference (nm) between the distances of the mapped beads (Angstrom) and the lengths of the itp (nm)."""
    d = [math.dist(cog[i], cog[j]) / 10 - b for (i, j), b in dist.items()]
    return math.sqrt(sum(x * x for x in d) / len(d)) if d else 0.0


def type_conflict(bead_type, own, shared):
    """
    Why a bead type cannot describe its atoms, or None. own / shared: elements of its heavy atoms.
    N and P beads need an N, O, P or S atom, X beads a halogen; C beads must not own an N, O or P atom.
    """
    m = re.match(r"^[ST]?([NPCXQD])", bead_type)
    if not m:
        return "not a Martini 3 bead type"
    if not own and not shared:
        return None  # a site without atoms, such as the ring centre of the sugars
    letter, polar, everything = m.group(1), {"N", "O", "P"}, set(own) | set(shared)
    if letter in "NP" and not everything & (polar | {"S"}):
        return "polar type without N, O, P or S"
    if letter == "X" and not everything & {"F", "Cl", "Br", "I"}:
        return "halogen type without a halogen"
    if letter == "C" and set(own) & polar:
        return "apolar type with N, O or P"
    return None


def note_conflicts(entry, report):
    count = {}
    for bead in entry["beads"]:
        for a in bead[1]:
            count[a] = count.get(a, 0) + 1
    el = [a[0] for a in entry["atoms"]]
    for k, (t, members, *_) in enumerate(entry["beads"]):
        why = type_conflict(t, [el[a] for a in members if count[a] == 1], [el[a] for a in members if count[a] > 1])
        if why:
            report.append(f"{entry['src']} {entry['id']}: bead {k + 1} {t} ({' '.join(el[a] for a in members)}): {why}")


def small_molecules(root, report):
    root = Path(root)
    names = {}
    for line in (root / "LIBRARY.md").read_text(encoding="utf8").splitlines():
        c = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(c) >= 3 and "`" in c[2]:
            names[c[0]] = (c[1], c[2].strip("`"))
    out, errors = [], []
    for folder in sorted((root / "models/mapping-cgbuilder/oplsaa-LigParGen").iterdir()):
        if not folder.is_dir():
            continue
        mol = folder.name
        itp = [p for sub in ("opt-mono", "opt-poly") for p in (root / "models/itps" / sub).glob(f"{mol}.itp")]
        ndx = list(folder.glob("*.ndx"))
        if len(itp) != 1 or len(ndx) != 1:
            report.append(f"sm {mol}: {len(itp)} CG itp, {len(ndx)} ndx files: left out")
            continue
        atoms, bonds = read_aa_itp(root / f"models/AA/oplsaa-LigParGen/{mol}_LigParGen.itp")
        xyz = read_pdb(root / f"models/AA/oplsaa-LigParGen/{mol}_LigParGen.pdb")
        groups = [g for _, g in read_ndx(ndx[0])]
        beads, dist = read_cg_itp(itp[0])
        if len(groups) != len(beads):
            report.append(f"sm {mol}: {len(groups)} beads in the ndx, {len(beads)} in the itp: left out")
            continue
        cog_itp = [p for sub in ("cog-mono", "cog-poly") for p in (root / "models/itps" / sub).glob(f"{mol}_cog.itp")]
        if cog_itp:
            cog_beads, cog_dist = read_cg_itp(cog_itp[0])
            if [b[1] for b in cog_beads] == [b[1] for b in beads]:
                dist = cog_dist
            else:
                report.append(f"sm {mol}: cog model {' '.join(b[1] for b in cog_beads)}, opt model {' '.join(b[1] for b in beads)}: opt used")
        cog = [tuple(sum(xyz[i][k] * w for i, w in g.items()) / sum(g.values()) for k in range(3)) for g in groups]
        errors.append((length_error(cog, dist), mol))
        elements = [e for _, e in atoms]
        h_atoms, h_bonds, new, _ = heavy_graph(elements, bonds)
        bead_list = [[beads[k][1], sorted(new[i] for i in groups[k] if i in new)] for k in range(len(beads))]
        mark_sites(bead_list, itp[0])
        dummies = [k + 1 for k, b in enumerate(bead_list) if b[0] == "U"]
        if dummies:
            report.append(f"sm {mol}: beads {dummies} are dummies (type U, no interactions): not listed")
            bead_list = [b for b in bead_list if b[0] != "U"]
        missing = set(range(len(h_atoms))) - {a for b in bead_list for a in b[1]}
        if missing:
            report.append(f"sm {mol}: {len(missing)} heavy atoms in no bead")
        name, smiles = names.get(mol, (mol, (root / f"models/SMILES/{mol}.smiles").read_text().strip()))
        smiles = {"INDO": "c1ccc2c(c1)cc[nH]2"}.get(mol, smiles)  # the published string of indole has no NH and does not parse
        if hydrogens_from_smiles([list(x) for x in h_atoms], h_bonds, smiles) != "same":
            raise ValueError(f"sm {mol}: the atomistic itp and the SMILES are different molecules")
        entry = {"id": mol, "name": readable(name.lower()), "src": "sm", "smiles": smiles, "file": itp[0].relative_to(root).as_posix(), "atoms": h_atoms, "bonds": h_bonds, "beads": bead_list}
        note_conflicts(entry, report)
        out.append(entry)
    errors.sort()
    report.append(f"sm: rms of mapped distances against published lengths: median {errors[len(errors) // 2][0]:.3f} nm; above 0.03 nm: " + ", ".join(f"{m} {e:.3f}" for e, m in errors if e > 0.03))
    return out


def number(text):
    text = (text or "").strip().replace("\u2212", "-")
    return float(text) if text else None


def cgsmiles_molecule(string):
    """
    (atoms, bonds, beads, bead names) of a CGsmiles string; a type comes from ;t= or from the bead name.
    The strings of both Martini 3 databases number their bonding operators, so "legacy" (BigSmiles) matching
    is needed: without it 114 of the 179 molecules of the metabolome come out with wrong bonds.
    """
    import cgsmiles

    cg, aa = cgsmiles.MoleculeResolver.from_string(string, legacy=True).resolve_all()
    nodes = sorted(aa.nodes)
    idx = {n: i for i, n in enumerate(nodes)}
    elements = [aa.nodes[n]["element"] for n in nodes]
    atoms, bonds, new, parent = heavy_graph(elements, [(idx[a], idx[b]) for a, b in aa.edges])
    shared = {new[idx[n]] for n in nodes if idx[n] in new and len(aa.nodes[n]["fragid"]) > 1}
    beads = []
    for k in sorted(cg.nodes):
        members = sorted({new[idx[n]] for n in nodes if k in aa.nodes[n]["fragid"] and idx[n] in new})
        weightless = [n for n in nodes if k in aa.nodes[n]["fragid"] and aa.nodes[n].get("weight", 1) == 0]
        w0 = sorted(new[idx[n]] for n in weightless if idx[n] in new)
        h0 = sorted({new[parent[idx[n]]] for n in weightless if idx[n] not in new} - shared)
        bead = [cg.nodes[k].get("t") or cg.nodes[k]["fragname"], members]
        note = {key: v for key, v in (("w0", w0), ("h0", h0)) if v}
        beads.append(bead + [note] if note else bead)
    return atoms, bonds, beads, [cg.nodes[k]["fragname"] for k in sorted(cg.nodes)]


def hydrogens_from_smiles(atoms, bonds, smiles):
    """
    Compares a heavy-atom graph with a SMILES. Returns "same", "hydrogens" (same bonds, other hydrogen counts:
    `atoms` is then changed to those of the SMILES) or "other molecule".
    """
    import networkx as nx
    from rdkit import Chem

    rd = Chem.MolFromSmiles(smiles)
    if rd is None:
        raise ValueError(f"SMILES not valid: {smiles}")
    a, b = nx.Graph(), nx.Graph()
    for i, (el, _) in enumerate(atoms):
        a.add_node(i, el=el)
    a.add_edges_from(bonds)
    for x in rd.GetAtoms():
        b.add_node(x.GetIdx(), el=x.GetSymbol())
    b.add_edges_from((x.GetBeginAtomIdx(), x.GetEndAtomIdx()) for x in rd.GetBonds())
    matcher = nx.algorithms.isomorphism.GraphMatcher(a, b, node_match=lambda x, y: x["el"] == y["el"])
    best = None
    for m in itertools.islice(matcher.isomorphisms_iter(), 5000):
        wrong = sum(atoms[i][1] != rd.GetAtomWithIdx(j).GetTotalNumHs() for i, j in m.items())
        if best is None or wrong < best[0]:
            best = (wrong, m)
        if not wrong:
            return "same"
    if best is None:
        return "other molecule"
    for i, j in best[1].items():
        atoms[i][1] = rd.GetAtomWithIdx(j).GetTotalNumHs()
    return "hydrogens"


# Entries of the metabolome table that contradict themselves; found by the comparisons in metabolome().
SWAP_CGSMILES = {"LASN": "LASP", "LASP": "LASN"}  # each row holds the CGsmiles of the other amino acid (compare the itps)
SWAP_SMILES = {"LGLN": "LGLU", "LGLU": "LGLN"}  # the same for the SMILES column
OTHER_SMILES = {"CHT": "C[N+](C)(C)CCO"}  # choline; the row holds the SMILES of carnosine
LEFT_OUT = {"A3P": "its CGsmiles has one nitrogen more than the molecule"}


def metabolome(root, report):
    root, out = Path(root), []
    with open(root / "misc/database.csv", encoding="utf8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    column = {name: {r["resname"]: (r[name] or "").strip() for r in rows} for name in ("CGsmiles", "Canonical SMILES")}
    fixed_h = []
    for r in rows:
        mol = r["resname"]
        if not (r["CGsmiles"] or "").strip():
            continue
        if mol in LEFT_OUT:
            report.append(f"met {mol}: left out, {LEFT_OUT[mol]}")
            continue
        smiles = OTHER_SMILES.get(mol) or column["Canonical SMILES"][SWAP_SMILES.get(mol, mol)]
        atoms, bonds, beads, names = cgsmiles_molecule(column["CGsmiles"][SWAP_CGSMILES.get(mol, mol)])
        verdict = hydrogens_from_smiles(atoms, bonds, smiles)
        if verdict == "other molecule":
            raise ValueError(f"met {mol}: CGsmiles and SMILES are different molecules")
        if verdict == "hydrogens":
            fixed_h.append(mol)
        # order and types of the published topology; the CGsmiles gives the atoms of each bead by its name
        published = [(f[4], f[1]) for sec, f in sections(root / f"itps/molecules/{mol}.itp") if sec == "atoms"]
        if mol in SWAP_CGSMILES:  # the same side chain has other names in the two rows
            names = [{"SQ4p": "BB0"}.get(b[0], "SC1" if len(b[1]) == 4 else "BB1") for b in beads]
        if sorted(names) != sorted(n for n, _ in published) or len(set(names)) != len(names):
            raise ValueError(f"met {mol}: beads {names} in the CGsmiles, {[n for n, _ in published]} in the itp")
        ordered = []
        for name, bead_type in published:
            bead = beads[names.index(name)]
            if bead[0] != bead_type:
                report.append(f"met {mol}: bead {name} is {bead[0]} in the CGsmiles, {bead_type} in the itp: itp used")
            ordered.append([bead_type, *bead[1:]])
            if not bead[1]:
                site = [f[1:] for sec, f in sections(root / f"itps/molecules/{mol}.itp") if sec and sec.startswith("virtual_sites") and int(f[0]) == len(ordered)]
                # virtual_sitesn: function, atoms; virtual_sites3: three atoms, function, parameters
                members = [] if not site else site[0][1:] if site[0][0] == "1" and len(site[0]) != 6 else site[0][:3]
                if len(members) < 2:
                    raise ValueError(f"met {mol}: bead {name} has no atoms and no virtual site line")
                ordered[-1].append({"c": [int(x) - 1 for x in members]})
        mark_sites(ordered, root / f"itps/molecules/{mol}.itp")
        covered = {a for b in ordered for a in b[1]}
        if len(covered) != len(atoms):
            report.append(f"met {mol}: {len(atoms) - len(covered)} heavy atoms in no bead")
        entry = {"id": mol, "name": readable(r["Metabolite name"]), "src": "met", "smiles": smiles, "file": f"itps/molecules/{mol}.itp", "atoms": atoms, "bonds": bonds, "beads": ordered}
        # kJ/mol: the column is called "Measured logP" but holds free energies (compare "Experimental dG" = 5.708 * logP)
        m = re.match(r"^\s*(-?[\d.]+)\s*\+/-\s*([\d.]+)", r["Measured logP"] or "")
        extra = {"logPexp": number(r["Experimental LogP"]), "ref": (r["experimental logP reference"] or "").strip() or None,
                 "dGcg": float(m.group(1)) if m else None, "dGcgErr": float(m.group(2)) if m else None,
                 "sasaCG": number(r["SASA CG"]), "sasaAA": number(r["SASA AA"])}
        entry.update({k: v for k, v in extra.items() if v is not None})
        note_conflicts(entry, report)
        out.append(entry)
    report.append(f"met: hydrogens taken from the SMILES (CGsmiles loses them on shared aromatic atoms): {' '.join(fixed_h)}")
    report.append(f"met: corrected rows: CGsmiles swapped {' '.join(SWAP_CGSMILES)}; SMILES swapped {' '.join(SWAP_SMILES)}; SMILES replaced {' '.join(OTHER_SMILES)}")
    return out


def atom_range(text):
    """"0-2" -> [0, 1, 2]; "4" -> [4]"""
    first, _, last = text.partition("-")
    return list(range(int(first), int(last or first) + 1))


def chains(table, root, itp, report):
    """Molecules of chains.tsv; the bead types are checked against the solvent itp where the molecule is in it."""
    from rdkit import Chem

    published, mol = {}, None
    for sec, f in sections(Path(root) / itp):
        if sec == "moleculetype":
            mol = f[0]
            published[mol] = []
        elif sec == "atoms":
            published[mol].append(f[1])
    out, not_in_itp = [], []
    for line in Path(table).read_text(encoding="utf8").splitlines():
        if not line or line.startswith("#"):
            continue
        mid, name, smiles, mapping, origin = line.split("\t")
        rd = Chem.MolFromSmiles(smiles)
        beads = [[t, atom_range(r)] for t, r in (b.split(":") for b in mapping.split())]
        if {a for _, g in beads for a in g} != set(range(rd.GetNumAtoms())):
            raise ValueError(f"{mid}: the beads do not cover the {rd.GetNumAtoms()} heavy atoms")
        if mid not in published:
            not_in_itp.append(mid)
        elif [t for t, _ in beads] != published[mid]:
            raise ValueError(f"{mid}: {[t for t, _ in beads]} here, {published[mid]} in {itp}")
        entry = {"id": mid, "name": name, "src": "sol", "smiles": smiles, **({"file": itp} if mid in published else {}), "atoms": [[a.GetSymbol(), a.GetTotalNumHs()] for a in rd.GetAtoms()],
                 "bonds": sorted(sorted((b.GetBeginAtomIdx(), b.GetEndAtomIdx())) for b in rd.GetBonds()), "beads": beads, "origin": origin}
        note_conflicts(entry, report)
        out.append(entry)
    report.append(f"sol: {len(out) - len(not_in_itp)} molecules with the bead types of the itp, from the table only: {' '.join(not_in_itp)}")
    return out


COVALENT_RADIUS = {"H": 0.31, "C": 0.76, "N": 0.71, "O": 0.66, "S": 1.05}  # Angstrom, Cordero et al. 2008


def bonds_by_distance(elements, xyz, slack=1.25):
    """Pairs closer than slack times the sum of their covalent radii (Angstrom); no H-H bonds."""
    out = []
    for j in range(len(elements)):
        for i in range(j):
            if not (elements[i] == elements[j] == "H") and math.dist(xyz[i], xyz[j]) < slack * (COVALENT_RADIUS[elements[i]] + COVALENT_RADIUS[elements[j]]):
                out.append((i, j))
    return out


def cg_molecules(path):
    """[(bead name, bead type, charge in e)] of every moleculetype of a CG itp."""
    out = []
    for sec, f in sections(path):
        if sec == "moleculetype":
            out.append([])
        elif sec == "atoms":
            out[-1].append((f[4], f[1], float(f[6])))
    return out


def lipid_groups(path):
    """SMILES (or None) and [(bead, [entries])] of the mapping.ndx of a lipid; entries are 0-based numbers or atom names."""
    smiles, groups = None, []
    for line in Path(path).read_text().splitlines():
        m = re.match(r"^\s*\[\s*(\S+)\s*\]", line)
        if line.startswith("#"):
            smiles = line.split(None, 1)[1].strip() if line.startswith("#SMILES") else smiles
        elif m:
            groups.append((m.group(1), []))
        elif line.split():
            groups[-1][1].append(line.split())
    # a group holds a line of names, a line of numbers or both; the numbers count where there are any
    return smiles, [(n, [x for row in (rows[-1:] if all(x.isdigit() for x in rows[-1]) else rows) for x in row]) for n, rows in groups if rows]


def lipid_entry(mol, name, file, elements, bonds, members, published, smiles, report):
    """One library entry from the atoms of each bead (indices into elements), or None with the reason in the report."""
    from rdkit import Chem

    atoms, heavy, new, _ = heavy_graph(elements, bonds)
    beads = [[t, sorted({new[i] for i in m if i in new})] for (_, t, _), m in zip(published, members)]
    missing = set(range(len(atoms))) - {a for b in beads for a in b[1]}
    if missing or not all(b[1] for b in beads):
        report.append(f"lip {mol}: {len(missing)} heavy atoms in no bead: left out")
        return None
    if Chem.MolFromSmiles(smiles) is None or hydrogens_from_smiles([list(x) for x in atoms], heavy, smiles) != "same":
        report.append(f"lip {mol}: the structure is another molecule than its SMILES: left out")
        return None
    entry = {"id": mol, "name": name, "src": "lip", "smiles": smiles, "file": file, "atoms": atoms, "bonds": heavy, "beads": beads}
    note_conflicts(entry, report)
    return entry


# Whole lipids with a mapping: SMILES of the table in Literature_known_lipids/README.md (DLDAP: with the two tails of the
# structure, both linoleyl; the table shows one oleyl tail). The amine of the *H forms is protonated.
WHOLE_LIPIDS = {
    "MC3": ("DLin-MC3-DMA", "CCCCCC=CCC=CCCCCCCCCC(CCCCCCCCC=CCC=CCCCCC)OC(=O)CCCN(C)C"),
    "KC2": ("DLin-KC2-DMA", "CCCCCC=CCC=CCCCCCCCCC1(OC(CO1)CCN(C)C)CCCCCCCCC=CCC=CCCCCC"),
    "DLDM": ("DLinDMA", "CCCCCC=CCC=CCCCCCCCCOCC(OCCCCCCCCC=CCC=CCCCCC)CN(C)C"),
    "DLDAP": ("DLinDAP", "N(C)(C)CC(OC(=O)CCCCCCCC=CCC=CCCCCC)COC(=O)CCCCCCCC=CCC=CCCCCC"),
}


def ionizable_lipids(root, report):
    root, out = Path(root) / "Lipid_parameters", []
    for ndx in sorted((root / "Fragments").rglob("mapping.ndx")):
        folder = ndx.parent
        parts = folder.relative_to(root / "Fragments").parts
        mol = "-".join(parts)
        cg = [p for p in (root / "Fragments" / parts[0]).glob("*.itp") if p.name == f"{parts[0]}.itp"]
        smiles, groups = lipid_groups(ndx)
        if len(cg) != 1 or not smiles:
            report.append(f"lip {mol}: {len(cg)} CG itp, SMILES {smiles}: left out")
            continue
        want = 1 if len(parts) > 1 and parts[1].startswith("Charged") else 0
        models = [m for m in cg_molecules(cg[0]) if round(sum(b[2] for b in m)) == want]
        if len(models) != 1 or [n for n, _ in groups] != [b[0] for b in models[0]]:
            report.append(f"lip {mol}: beads {' '.join(n for n, _ in groups)}, in the itp {' | '.join(' '.join(b[0] for b in m) for m in models)}: left out")
            continue
        text = [line for line in (folder / "single.pdb").read_text().splitlines() if line.startswith(("ATOM", "HETATM"))]
        elements = [re.search("[A-Za-z]", line[12:16]).group(0).upper() for line in text]
        if len(elements) > 200:
            report.append(f"lip {mol}: single.pdb holds {len(elements)} atoms, not one molecule: left out")
            continue
        entry = lipid_entry(mol, f"lipid fragment {parts[0].replace('_', '/') if re.fullmatch('[A-Z0-9]{2}_[A-Z0-9]{2}', parts[0]) else readable(parts[0])}" + (" (protonated)" if want else ""),
                            f"Lipid_parameters/Fragments/{parts[0]}/{parts[0]}.itp", elements,
                            bonds_by_distance(elements, read_pdb(folder / "single.pdb")), [[int(x) for x in g] for _, g in groups], models[0], smiles, report)
        if entry:
            out.append(entry)
    for base, (name, smiles) in WHOLE_LIPIDS.items():
        for mol in (base, base + "H"):
            folder = root / "Literature_known_lipids" / mol
            _, groups = lipid_groups(folder / "Mapping/mapping.ndx")
            published = cg_molecules(folder / f"{mol}.itp")[0]
            candidates = [p for p in (folder / "Mapping").glob("*.itp") if p.stem not in ("CLA", "SOD", "POPC", "TIP3", "forcefield")]
            if len(candidates) != 1 or [n for n, _ in groups] != [b[0] for b in published]:
                report.append(f"lip {mol}: {len(candidates)} atomistic itps; beads {' '.join(n for n, _ in groups)}, in the itp {' '.join(b[0] for b in published)}: left out")
                continue
            atoms, bonds = read_aa_itp(candidates[0])
            index = {n: i for i, (n, _) in enumerate(atoms)}
            unknown = [x for _, g in groups for x in g if x not in index]
            if unknown:
                report.append(f"lip {mol}: names of the mapping that the atomistic itp does not have: {' '.join(unknown)}")
            entry = lipid_entry(mol, name + (" (protonated)" if mol != base else ""), f"Lipid_parameters/Literature_known_lipids/{mol}/{mol}.itp", [e for _, e in atoms], bonds, [[index[x] for x in g if x in index] for _, g in groups],
                                published, smiles.replace("N(C)(C)C", "[NH+](C)(C)C").replace("N(C)C", "[NH+](C)C") if mol != base else smiles, report)
            if entry:
                out.append(entry)
    return out


def give_unlisted(atoms, bonds, groups):
    """
    Gives every heavy atom that no bead lists to the bead that holds most of its neighbours, the smallest of equals, and
    returns for each bead the atoms it got that way: the published mapping leaves them out of the position (w0).
    `groups` (sets of atoms) is changed.
    """
    nbr = [[] for _ in atoms]
    for i, j in bonds:
        nbr[i].append(j)
        nbr[j].append(i)
    got = [set() for _ in groups]
    left = [a for a in range(len(atoms)) if not any(a in g for g in groups)]
    while left:
        # the atom with most neighbours in one bead goes first, so that a carbonyl carbon joins its own oxygen
        near, _, _, a, k = max((sum(b in g for b in nbr[a]), -len(g), -a, a, k) for a in left for k, g in enumerate(groups))
        if not near:
            raise ValueError(f"atom {a} is bonded to no bead")
        groups[k].add(a)
        got[k].add(a)
        left.remove(a)
    return got


def steroid_hormones(root, report):
    from rdkit import Chem

    root, out = Path(root), []
    topology = "martini_v3.0.0_steroid_hormones_v1.itp"
    macro = dict(re.findall(r"^#define\s+(bt_\S+)\s+(\S+)", (root / topology).read_text(), re.M))
    published, mol = {}, None
    for sec, f in sections(root / topology):
        if sec == "moleculetype":
            mol = f[0]
            published[mol] = []
        elif sec == "atoms" and f[1] != "U":  # U: a particle of the frame, without interactions
            published[mol].append((f[4], macro[f[1]]))
    for line in Path(__file__).with_name("steroids.tsv").read_text(encoding="utf8").splitlines():
        if line.startswith("#"):
            continue
        mol, name, smiles = line.split("\t")
        folder = root / f"{name}-{mol}"
        text = [x for x in (folder / "average.pdb").read_text().splitlines() if x.startswith(("ATOM", "HETATM"))]
        elements, xyz = [x[76:78].strip().capitalize() for x in text], read_pdb(folder / "average.pdb")
        new = {i: k for k, i in enumerate(i for i, el in enumerate(elements) if el != "H")}
        atoms = [[elements[i], 0] for i in new]
        near = [(new[i], new[j]) for i, j in bonds_by_distance(elements, xyz) if i in new and j in new]
        # in an averaged structure two atoms can come as near as bonded ones: the SMILES says which bonds are too many
        for cut in itertools.combinations(range(len(near)), len(near) - Chem.MolFromSmiles(smiles).GetNumBonds()):
            bonds = sorted(sorted(b) for k, b in enumerate(near) if k not in cut)
            if hydrogens_from_smiles(atoms, bonds, smiles) != "other molecule":
                break
        else:
            raise ValueError(f"ste {mol}: the averaged structure and the SMILES are different molecules")
        groups = read_ndx(folder / "mapping.ndx")
        if [n for n, _ in groups] != [n for n, _ in published[mol]]:
            raise ValueError(f"ste {mol}: beads {[n for n, _ in groups]} in the ndx, {[n for n, _ in published[mol]]} in the itp")
        members = [{new[i] for i in g if i in new} for _, g in groups]
        got = give_unlisted(atoms, bonds, members)
        beads = [[t, sorted(m), *([{"w0": sorted(w)}] if w else [])] for (_, t), m, w in zip(published[mol], members, got)]
        entry = {"id": mol, "name": name, "src": "ste", "smiles": smiles, "file": topology, "atoms": atoms, "bonds": bonds, "beads": beads}
        note_conflicts(entry, report)
        out.append(entry)
    report.append(f"ste: heavy atoms that the mappings leave out, given to the bead with most of their neighbours (w0): {sum(len(b[2]['w0']) for m in out for b in m['beads'] if len(b) > 2)}")
    return out


# Amino acids with a mapping for the names of the Amber force fields: one letter, and hydrogens of the side chain where
# the state is not the one of the SMILES. HID is left out: its file gives CG to another bead than those of HIE and HIP do.
AMINO_ACIDS = {
    "ALA": ("A", {}), "ARG": ("R", {"NE": 1, "NH1": 2, "NH2": 2}), "ASN": ("N", {}), "ASP": ("D", {"OD1": 0, "OD2": 0}), "ASH": ("D", {}), "CYS": ("C", {}),
    "GLN": ("Q", {}), "GLU": ("E", {"OE1": 0, "OE2": 0}), "GLH": ("E", {}), "GLY": ("G", {}), "HIE": ("H", {"ND1": 0, "NE2": 1}), "HIP": ("H", {"ND1": 1, "NE2": 1}),
    "ILE": ("I", {}), "LEU": ("L", {}), "LYS": ("K", {"NZ": 3}), "LYN": ("K", {}), "MET": ("M", {}), "PHE": ("F", {}), "PRO": ("P", {}), "SER": ("S", {}),
    "THR": ("T", {}), "TRP": ("W", {}), "TYR": ("Y", {}), "VAL": ("V", {}),
}
STATE_WORDS = {"ASH": "Asp (neutral)", "GLH": "Glu (neutral)", "LYN": "Lys (neutral)", "HIE": "His", "HIP": "His (protonated)"}


def amino_acids(root, report):
    from rdkit import Chem

    data, out = Path(root) / "vermouth/data", []
    topology = "force_fields/martini3001/05-aminoacids.ff"
    backbone = re.search(r"^prot_default_bb_type\s+(\S+)", (data / topology).read_text(), re.M)[1]
    published, res = {}, None
    for sec, f in sections(data / topology):
        if sec == "moleculetype":
            res = f[0]
            published[res] = []
        elif sec == "atoms":
            published[res].append((f[4], f[1].replace("$prot_default_bb_type", backbone)))
    for res, (letter, hydrogens) in AMINO_ACIDS.items():
        peptide = Chem.MolFromSequence(f"G{letter}G")
        where = [(a.GetPDBResidueInfo().GetResidueNumber(), a.GetPDBResidueInfo().GetName().strip()) for a in peptide.GetAtoms()]
        at = {w: i for i, w in enumerate(where)}
        atoms = [[a.GetSymbol(), a.GetTotalNumHs()] for a in peptide.GetAtoms()]
        for w, h in {(1, "N"): 3, (3, "OXT"): 0, **{(2, n): h for n, h in hydrogens.items()}}.items():
            atoms[at[w]][1] = h
        members, w0 = {n: set() for n, _ in published[res]}, {n: set() for n, _ in published[res]}
        for sec, f in sections(data / f"mappings/martini3001/{res.lower()}.amber.map"):
            name = "CD1" if (res, f[1:2]) == ("ILE", ["CD"]) else f[1] if len(f) > 1 else ""
            if sec != "atoms" or (2, name) not in at:  # hydrogens follow their heavy atom
                continue
            for bead in f[2:]:
                members[bead.strip("!")].add(at[2, name])
                if bead.startswith("!"):
                    w0[bead.strip("!")].add(at[2, name])
        missing = {i for (n, _), i in at.items() if n == 2} - set().union(*members.values())
        if missing:
            raise ValueError(f"aa {res}: atoms in no bead: {sorted(where[i][1] for i in missing)}")
        # the ends carry the charges that martinize2 gives them (10-modifications.ff: N-ter and C-ter, Q5)
        beads = [["Q5", [i for (n, _), i in at.items() if n == 1]]] + [[t, sorted(members[n]), *([{"w0": sorted(w0[n])}] if w0[n] else [])] for n, t in published[res]]
        beads.append(["Q5", [i for (n, _), i in at.items() if n == 3]])
        entry = {"id": f"G{res}G", "name": f"Gly-{STATE_WORDS.get(res, res.capitalize())}-Gly", "src": "aa", "smiles": peptide_smiles(peptide, atoms), "file": f"vermouth/data/{topology}", "atoms": atoms,
                 "bonds": sorted(sorted((b.GetBeginAtomIdx(), b.GetEndAtomIdx())) for b in peptide.GetBonds()), "beads": beads}
        note_conflicts(entry, report)
        out.append(entry)
    return out


def peptide_smiles(peptide, atoms):
    """The SMILES of the peptide in the charge state that the hydrogens of `atoms` say."""
    from rdkit import Chem

    m = Chem.RWMol(peptide)
    for a, (_, h) in zip(m.GetAtoms(), atoms):
        a.SetFormalCharge(a.GetFormalCharge() + h - a.GetTotalNumHs())
        a.SetNumExplicitHs(h)
        a.SetNoImplicit(True)
    Chem.SanitizeMol(m)
    return Chem.MolToSmiles(m)


def commit(path):
    return subprocess.run(["git", "-C", str(path), "log", "-1", "--format=%H"], capture_output=True, text=True, check=True).stdout.strip()


def main():
    logging.disable(logging.WARNING)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sm", required=True)
    ap.add_argument("--met", required=True)
    ap.add_argument("--ff", required=True, help="clone of marrink-lab/martini-forcefields")
    ap.add_argument("--lip", required=True)
    ap.add_argument("--ste", required=True)
    ap.add_argument("--aa", required=True, help="clone of marrink-lab/vermouth-martinize")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    report = []
    solvents = "martini_forcefields/regular/v3.0.0/gmx_files/martini_v3.0.0_solvents_v1.itp"
    sm, met, sol = small_molecules(a.sm, report), metabolome(a.met, report), chains(Path(__file__).with_name("chains.tsv"), a.ff, solvents, report)
    lip = ionizable_lipids(a.lip, report)
    ste, aa = steroid_hormones(a.ste, report), amino_acids(a.aa, report)
    data = {
        "sources": {
            "sm": {"title": "Martini 3 small-molecule database", "url": "https://github.com/Martini-Force-Field-Initiative/M3-Small-Molecules", "commit": commit(a.sm), "licence": "Apache-2.0",
                   "cite": "R. Alessandri et al., Adv. Theory Simul. 2022, 5, 2100391", "doi": "10.1002/adts.202100391"},
            "met": {"title": "Martini 3 Metabolome", "url": "https://github.com/Martini-Force-Field-Initiative/M3-Metabolome", "commit": commit(a.met), "licence": "Apache-2.0",
                    "cite": "C. Brasnett et al., J. Chem. Theory Comput. 2026, 22, 5858", "doi": "10.1021/acs.jctc.6c00463"},
            "sol": {"title": "Martini 3 solvents (martini_v3.0.0_solvents_v1.itp)", "url": "https://github.com/marrink-lab/martini-forcefields", "commit": commit(a.ff), "licence": "Apache-2.0",
                    "cite": "P. C. T. Souza et al., Nat. Methods 2021, 18, 382", "doi": "10.1038/s41592-021-01098-3"},
            "lip": {"title": "Martini 3 ionizable lipids", "url": "https://github.com/Martini-Force-Field-Initiative/M3_Ionizable_Lipids", "commit": commit(a.lip), "licence": "Apache-2.0",
                    "cite": "L. R. Kjølbye et al., J. Chem. Theory Comput. 2026, 22, 1069", "doi": "10.1021/acs.jctc.5c01207"},
            "ste": {"title": "Martini 3 steroid hormones", "url": "https://github.com/Martini-Force-Field-Initiative/M3-Steroid-Hormones", "commit": commit(a.ste), "licence": "Apache-2.0",
                    "cite": "T. Z. Madaloz et al., J. Chem. Inf. Model. 2026", "doi": "10.1021/acs.jcim.6c03293"},
            "aa": {"title": "Martini 3 amino acids (martinize2)", "url": "https://github.com/marrink-lab/vermouth-martinize", "commit": commit(a.aa), "licence": "Apache-2.0",
                   "cite": "P. C. T. Souza et al., Nat. Methods 2021, 18, 382", "doi": "10.1038/s41592-021-01098-3"},
        },
        "molecules": sm + met + sol + lip + ste + aa,
    }
    Path(a.out).write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    print("\n".join(report))
    for key, mols in (("sm", sm), ("met", met), ("sol", sol), ("lip", lip), ("ste", ste), ("aa", aa)):
        print(f"{key}: {len(mols)} molecules, {sum(len(m['atoms']) for m in mols)} heavy atoms, {sum(len(m['beads']) for m in mols)} beads")
    print(f"wrote {a.out} ({Path(a.out).stat().st_size / 1024:.0f} kB)")


if __name__ == "__main__":
    main()
