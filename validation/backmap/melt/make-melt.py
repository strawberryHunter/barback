"""A melt of atactic polystyrene where every atom is known: python validation/melt/make-melt.py

Forty chains of eight units (the test molecule polystyrene8) are pressed together and cooled with OpenFF Sage 2.1 and
OpenMM. The last picture is the answer that has to come out again from its beads. Lengths in the files are nm.

Settings: Langevin thermostat, friction 5 /ps, time step 2 fs, bonds to hydrogen constrained, PME, cut-off 0.9 nm.
60 ps at 600 K and 1000 bar, 60 ps at 600 K and 1 bar, then from 600 K to 300 K in 120 ps and 60 ps at 300 K, 1 bar.
Charges are Gasteiger charges: good enough for a packing, not for anything else.
"""
import json
import pathlib
import sys

import numpy as np
import openmm
import openmm.app as app
import openmm.unit as unit
from openff.toolkit import ForceField, Molecule, Topology
from rdkit import Chem
from rdkit.Chem import AllChem

HERE = pathlib.Path(__file__).parent
CHAINS = 40
GRID = (4, 4, 3)
SPACING = 2.4  # nm


def say(*words):
    print(*words, flush=True)


known = json.loads((HERE.parent / "molecules" / "polystyrene8.json").read_text())
rdmol = Chem.AddHs(Chem.MolFromSmiles(known["smiles"]))
# The atoms must be in the order of the test molecule
if [a.GetSymbol() for a in rdmol.GetAtoms()] != known["elements"] or [[b.GetBeginAtomIdx(), b.GetEndAtomIdx()] for b in rdmol.GetBonds()] != known["bonds"]:
    raise SystemExit("the atoms are not in the order of validation/molecules/polystyrene8.json")
ids = list(AllChem.EmbedMultipleConfs(rdmol, CHAINS, randomSeed=11, useRandomCoords=True))
if len(ids) != CHAINS:
    raise SystemExit(f"{len(ids)} shapes instead of {CHAINS}")
AllChem.MMFFOptimizeMoleculeConfs(rdmol, maxIters=300)
count = rdmol.GetNumAtoms()
say("chains", CHAINS, "atoms each", count)

molecule = Molecule.from_rdkit(rdmol, allow_undefined_stereo=False)
molecule.assign_partial_charges("gasteiger")
topology = Topology.from_molecules([molecule] * CHAINS)
system = ForceField("openff-2.1.0.offxml").create_openmm_system(topology, charge_from_molecules=[molecule])
for force in system.getForces():
    if isinstance(force, openmm.NonbondedForce):
        force.setNonbondedMethod(openmm.NonbondedForce.PME)
        force.setCutoffDistance(0.9 * unit.nanometer)
        force.setUseDispersionCorrection(True)

random = np.random.default_rng(11)
positions = np.zeros((CHAINS * count, 3))
for m in range(CHAINS):
    x = rdmol.GetConformer(ids[m]).GetPositions() / 10
    x = x - x.mean(axis=0)
    q, _ = np.linalg.qr(random.normal(size=(3, 3)))
    if np.linalg.det(q) < 0:
        q[:, 0] = -q[:, 0]
    cell = np.array([m % GRID[0], (m // GRID[0]) % GRID[1], m // (GRID[0] * GRID[1])])
    positions[m * count:(m + 1) * count] = x @ q.T + (cell + 0.5) * SPACING
box = np.array(GRID) * SPACING
system.setDefaultPeriodicBoxVectors(*(openmm.Vec3(*(np.eye(3)[k] * box[k])) for k in range(3)))
barostat = openmm.MonteCarloBarostat(1000 * unit.bar, 600 * unit.kelvin, 25)
system.addForce(barostat)
integrator = openmm.LangevinMiddleIntegrator(600 * unit.kelvin, 5 / unit.picosecond, 2 * unit.femtosecond)
try:
    platform = openmm.Platform.getPlatformByName("OpenCL")
    simulation = app.Simulation(topology.to_openmm(), system, integrator, platform)
except Exception as error:  # no graphics card for it: the processor does it
    say("OpenCL does not work here:", str(error)[:120])
    platform = openmm.Platform.getPlatformByName("CPU")
    simulation = app.Simulation(topology.to_openmm(), system, integrator, platform, {"Threads": "4"})
say("platform", platform.getName())
simulation.context.setPositions(positions * unit.nanometer)
simulation.minimizeEnergy(maxIterations=500)
simulation.context.setVelocitiesToTemperature(600 * unit.kelvin, 11)
mass = sum(a.mass.m_as("dalton") if hasattr(a.mass, "m_as") else a.mass for a in molecule.atoms) * CHAINS


def density():
    volume = simulation.context.getState().getPeriodicBoxVolume().value_in_unit(unit.nanometer**3)
    return mass / 6.02214e23 / (volume * 1e-21)


def run(ps, kelvin, bar, name):
    integrator.setTemperature(kelvin * unit.kelvin)
    simulation.context.setParameter(openmm.MonteCarloBarostat.Temperature(), kelvin)
    simulation.context.setParameter(openmm.MonteCarloBarostat.Pressure(), bar)
    simulation.step(int(ps * 500))
    say(f"{name}: {ps} ps at {kelvin} K and {bar} bar, density {density():.3f} g/cm3")


run(60, 600, 1000, "pressed")
run(60, 600, 1, "let go")
for kelvin in range(575, 299, -25):
    run(10, kelvin, 1, "cooled")
run(60, 300, 1, "at rest")

state = simulation.context.getState(getPositions=True, enforcePeriodicBox=False)
x = state.getPositions(asNumpy=True).value_in_unit(unit.nanometer)
vectors = state.getPeriodicBoxVectors(asNumpy=True).value_in_unit(unit.nanometer)
box = [float(vectors[k][k]) for k in range(3)]
out = {"molecule": "polystyrene8", "chains": CHAINS, "box": [round(v, 5) for v in box], "density": round(density(), 4),
       "positions": [round(float(v), 4) for v in x.reshape(-1)]}
(HERE / "polystyrene-melt.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
say("box", out["box"], "nm; written", len(out["positions"]) // 3, "atoms")
