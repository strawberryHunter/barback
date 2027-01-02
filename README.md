# Barback

**Atoms to Martini 3 beads, and beads back to atoms, in one place.** Drop an atomistic structure and get a
Martini 3 model: which atoms become which bead, what type each bead is and why, the files to run it, a report
and a short film. Drop a coarse-grained system and get its atoms back, checked and ready for GROMACS. In the
browser, on the command line and behind an MCP server, with nothing uploaded. It sends a request only when
you ask for one: a structure by name or SMILES, or a measured log P, from PubChem, and the public Martini 3
parameter file for the run folder.

→ **[Open Barback](https://strawberryhunter.github.io/barback/)** · [ATP demo](https://strawberryhunter.github.io/barback/?example=ATP) · [Cholesterol demo](https://strawberryhunter.github.io/barback/?example=cholesterol) · [Bead Types guide](https://strawberryhunter.github.io/barback/?view=guide)

![The first screen of Barback: ATP as Martini 3 beads on the left of a line and as atoms on the right, and below it the button to choose a structure](docs/screenshot.png)

## What it does

Hand it a PDB, GRO, XYZ, MOL/SDF, MOL2 or Martini ITP file — or no file at all: type a name or a SMILES string
and PubChem sends the 3D structure, or paste the text of a structure file anywhere on the page — and it will

- **work out the mapping**: all the ways the heavy atoms can be cut into groups, scored by a graph network
  trained on the published Martini 3 mappings, with the probability of every bead, and the next most
  likely ways to cut it beside it;
- **choose the bead types** from two answers, averaged: a small graph network and a hundred decision trees,
  both trained on the published beads. Every bead keeps its runners-up, and the published beads that look
  like it are drawn beside them, so you can judge and pick another type;
- **recognise a published molecule** and then use the published model instead of guessing;
- **write the files**: a GROMACS index of the mapping, a `.map` for martinize2, a `.itp` with bonds,
  constraints, improper dihedrals, virtual sites and exclusions, and a coarse-grained `.gro`;
- **fit the bonded terms to an atomistic run**: give a trajectory of the same atoms (a PDB file with several
  models or a `.gro` file with several frames) and every frame is mapped to beads. The page draws each bond
  length (nm) and each angle (degrees) of the atoms beside the model's, and writes a second topology with
  the mean lengths, the angles the first one does not have, and force constants k = RT/sd² (kJ mol⁻¹ nm⁻²
  and kJ mol⁻¹ rad⁻², at the temperature of the run in K). From an `.xtc` file:
  `gmx trjconv -s md.tpr -f md.xtc -o traj.pdb -pbc mol`. Rectangular and triclinic boxes (dodecahedron,
  octahedron, hexagonal, arbitrary `.gro` / PDB `CRYST1`) are supported;
- **hand you a folder that runs**: one press, one zip: the molecule in a box of Martini 3 water (sodium or
  chloride if it is charged), `topol.top`, the run settings of the Martini 3 example file, the particle types
  the box needs copied line by line out of `martini_v3.0.0.itp`, and `run.sh`. Unzip, `bash run.sh`. The
  folders of caffeine, ATP and ibuprofen ran in GROMACS 2024.5 with no LINCS warning; four ring beads that
  are not in one plane are held by five constraints and an improper dihedral at the mapped angle, because six
  constraints on four beads made LINCS fail;
- **check the model**: the solvent-accessible surface and the radius of gyration of the atoms against the beads,
  and what is known about how the molecule shares out between oil and water, with the measured octanol-water
  log P looked up at PubChem when you ask for it;
- **say what every type stands for**: a page with four figures (a published molecule cut into beads, a type
  taken apart letter by letter, the three sizes to scale, every level on one line from oil to water) and a row
  for each level: how much more strongly water holds a regular bead of it than oil does, in kJ/mol, as a number,
  in words and as a bar with its ends named, beside the chemical groups the published models give the level,
  drawn;
- **explain itself**: a PDF report and a 22–30 s MP4 of the molecule becoming a Martini 3 model;
- **show what it learned from**: a page with the data sets, the trained models that run in the page, and how
  each kind of model tests on molecules it has not seen.

Everything runs in your browser. The same engine runs on the command line and behind an MCP server, so an
assistant can map a molecule while you work.

## Beads back to atoms

Hand it the `.gro` of a Martini system and, for each kind of molecule in it, one structure with all its atoms
(`.pdb`, `.gro`, `.mol2` or `.sdf`), its `.map` file and, if you have it, its `.itp`. The page has two places for them, **Beads (CG)** and
**Atoms (AA) and maps**; a file dropped in the wrong one, or all of them dropped anywhere at once, is read and
put where it belongs. Martini water (`W`, `SW`, `TW`) and ions of one atom need no files. A `.map` is what Barback writes
when it maps a molecule, so the round trip is one button: **Back to atoms** on a mapped molecule. It will

- **place the atoms of every molecule on its beads**, across the periodic box: each molecule starts as pieces,
  one per bead, and its distances and the hand of its centres are put right again and again while atoms that
  come too close push each other away (position based dynamics);
- **check what it made** and say `ok` or `LOOK` for each of six things: how far the atoms sit from their beads
  (`LOOK` above 0.05 nm, root mean square), bond lengths against the structure you gave (above 0.01 nm),
  centres that turned their hand, double bonds that went from cis to trans, bonds that run through a ring,
  and the two closest atoms more than three bonds apart (below 0.1 nm). These limits are Barback's own: they
  say when to look, not that a structure is right;
- **say the same molecule by molecule**: a row for each name (how many, how far their atoms sit from the
  beads, their bonds, hands, double bonds, how many have a part in a bond through a ring, their closest
  atoms), then every molecule that is over one of those limits by itself, the worst first, with what is wrong
  with it and where it is: `PS8 3 (residue 3, from atom 273)` of `atoms.gro`. On the page **Show** puts that
  molecule alone in the picture;
- **write the folder for GROMACS**: `atoms.gro`, a `topol.top` whose `[ molecules ]` is in the order of the
  atoms and which includes the `.itp` files you gave, `em.mdp`, `relax.mdp` and `relax.sh`;
- **show both in one picture**: the beads and the atoms that came out of them, with a slider from one to the
  other, one molecule at a time if you like.

Beads nobody gave a structure for are named, counted and left out of both `atoms.gro` and `topol.top`; a file
that cannot be read is refused with the reason. A position that is not a number is never written.

**Three systems to try, one click each.** A melt of 40 polystyrene chains, ibuprofen in water, and ibuprofen
with caffeine in one box of water (two kinds of molecule, each with its own structure and map). Their files are
in `public/example/back*/`; the water boxes are what Barback itself made of `ibuprofen.pdb` and `caffeine.pdb`.
On the way there the page offers six molecules; `cholesterol.sdf` and `aspirin.sdf` are 3D records from PubChem
(compounds 5997 and 2244), as downloaded.

**What the first run is, so you can change it.** `em.mdp` is a steepest descent until the largest force is
below 1000 kJ/mol/nm, or 5000 steps. `relax.mdp` is 20 ps at constant volume with a time step of 1 fs,
v-rescale at the temperature you choose (300 K unless you say otherwise) and constraints on bonds to hydrogen.
The cut-offs follow the force field you name: CHARMM36 switches forces off between 1.0 and 1.2 nm, AMBER cuts
off at 1.0 nm. They are a starting point: check every line against what your force field asks for.

**What it does not do yet.** No polarizable water. `topol.top` names what it still needs (the force field, and the topology of a molecule you gave no `.itp` for). On the way back, bonds that run through a ring are automatically retried with fresh seeds (up to 4 repair passes). On the way forward, multi-entry `.sdf` and `.mol2` batch files map up to 50 molecules at once with a one-click batch `.zip` download.

**How it was checked.** Eight molecules and a melt of 40 polystyrene chains whose atoms are known were turned
into beads and put back from another shape of the molecule: in the melt the heavy atoms end 0.016 nm from the
answer, no centre of 320 has the wrong hand, no bond runs through any of 320 rings, and the closest atoms are
0.143 nm apart ([`validation/backmap.json`](validation/backmap.json)). What was written then went through
GROMACS 2024.5 itself ([`validation/backmap/gromacs.sh`](validation/backmap/gromacs.sh)): 216 beads of water
as 864 TIP3P molecules, and the melt as 5,440 atoms with OPLS-AA types from `gmx x2top`. Both pass
`gmx grompp` without a warning or a note; the minimization converges in 8 and in 171 steps; the 20 ps that
follow run at 305 K and 304 K with no LINCS warning. Wrapped and shifted boxes, residue numbers that all say
1, files with Windows line ends, triclinic boxes (rhombic dodecahedron, hexagonal), zero-volume boxes and more than 99,999 atoms are tests of
their own (`src/lib/backmap/stress.test.ts`). So is the list by molecule: six chains folded into a box of
2 nm, where 816 atoms have no room, are all six named, each at the residue and the atom where `atoms.gro`
has it, and their numbers add up to those of the whole system; in the three examples no molecule is named.

## How good is it

Measured by leaving molecules out of the library of 387 published models and asking for them again. How each
number is measured, with a worked example, is on the page "How it was tested"
([live](https://strawberryhunter.github.io/barback/?view=method)); what the engine does step by step, and how
these numbers have moved from one version to the next, is on "How it works"
([live](https://strawberryhunter.github.io/barback/?view=engine)).

| | mapping identical | published beads found | bonds right | type identical | type identical, no equal bead learned | within one level | atoms and type both right |
|---|---|---|---|---|---|---|---|
| random folds | 77.5 % | 89.9 % | 95.7 % | 90.7 % | 77.9 % | 96.3 % | 83 % |
| the most similar molecules left out | 57 % | 78.4 % | 91.6 % | 82.4 % | 76.3 % | 92.1 % | 66.3 % |
| 172 molecules from a library it has never seen (547 beads) | 69.2 % | 69.7 % | 86.2 % | 71.8 % | 69.9 % | 94.7 % | 49.7 % |

Types are asked for 2,154 beads of 383 molecules in the first two rows, mappings for 342 of these molecules: the 18
steroids and 24 amino acids added in 0.9.0 teach bead types only, because the mapping model of that version, trained
on them too, found fewer of the other published mappings. Left out of the mapping model as they are, a new steroid
or peptide should not be expected to get the published mapping.

Since 0.10.0 a graph network scores the mappings; before, 90 log-linear weights did. On the same molecules the
published mapping went from 68.7 % to 77.5 % in the first row, from 43.3 % to 57 % in the second and from 59.3 %
to 69.2 % in the third, a library that was not looked at while the network was built.

Since 0.11.0 the network also learns from 3,000 molecules that nobody has modelled (`scripts/make_molecules.py`):
published molecules are cut at a single bond and joined crosswise, given a common group in place of a hydrogen, or a
CH of an aromatic ring becomes N. They have no published mapping, but a bead of the parent that the change does not
touch (no atom of it changed or within two bonds of one that did) should still be a bead. The network is asked to
make such mappings likely and is left free in the rest of the molecule. In 0.11.0 that was worth
1.2 points in the first row and 2.0 in the second; on the library never seen it cost 1.2 points (two molecules). What the engine does on those made molecules, where there is no answer to
compare with, is in [`validation/made.json`](validation/made.json) (`scripts/check_made.ts`).

Since 0.12.0 what the networks read of a published molecule does not depend on the order of its atoms. In a nitro
group, an imide anion or a protonated imidazole the charge belongs to two atoms, but it was given to one of them, and
which one followed from the order; the labels now treat the two alike. That touched 8 of the 387 published
molecules. It rarely changed the answer: with the atoms numbered backwards, one published molecule (protonated
histidine) and one of the 3,000 made ones got other beads, and now none does. Twelve made molecules, all flavins with a
negative charge, got another bead type and still do. Against 0.11.0, with both networks trained again, the published
mapping stayed the same in the first row and went up by 1.2 points in the second and 1.8 in the third (three
molecules won, none lost), which is within chance.

0.12.0 also mends the topologies of some fused rings. Where a group hung on a bead that is written as a virtual
site, the bond between them was left out, and the molecule came apart in a run without any warning: in one
nucleoside two beads that belong 0.2 nm apart were 2.3 nm apart after 400 ps in water. Of 400 made molecules 6 were
written in two pieces. The published models bond such a pair like any other (1-ethylnaphthalene is one), and now
Barback does too; `scripts/check_made.ts` checks that every topology holds its molecule in one piece. **If you ran a
model from an earlier version, look for a virtual site with a neighbour outside its ring and no bond between them,
and write the files again.**

Because the settings of the network were chosen among several, it was also put through a split into training,
validation and test molecules (60, 20 and 20 %, five times, so that every molecule is tested once;
[`validation/mapping-split.json`](validation/mapping-split.json)): the settings are chosen on the validation
molecules and the test molecules are looked at once. In 0.11.0 and 0.12.0 the choice was whether to train with the
made molecules, which the validation molecules took in 3 of the 5 parts of the second row and 2 of 5 in the first.
More numbers about each atom (the groups it belongs to, which the type network reads) were tried in 0.12.0 as well
and left out: in the four parts looked at they found 2 to 5 points fewer of the published mappings on the validation
molecules.

| published mapping found, test molecules only | network | log-linear weights |
|---|---|---|
| split at random | 75.7 % | 68.7 % |
| similar molecules never split | 54.7 % | 40.9 % |

69 of the 342 molecules are nucleotides of one family. With the similar molecules left out they tend to be right or
wrong together, so the second rows move by several points with the random start of the training.

The type is the mean of two answers, a graph network and a hundred randomized decision trees. Alone they are
right 90.4 % and 90 % of the time in the first row, 79.6 % and 81.7 % in the second, 72.4 % and 68.9 % in the third.
On the random folds they agree on 93.6 % of beads; there the type is right 94.2 % of the time, against
39.4 % where they do not, so the page marks the beads the two agree on. Many beads occur in several molecules
with the same surroundings and are easy; the fifth column counts only those without an equal among the beads
learned from.

When the trees joined in 0.9.0, types went, against 0.8.4 and on the same 342 molecules, from 88.3 % to 89.9 %
in the first row and from 77.5 % to 81.8 % in the second (molecules with the same skeleton are now always left out together, which makes that test
stricter). On the library never seen they went from 70.4 % to 71.8 %, which is within chance for 547 beads.
The seven other kinds of model on the same beads and folds all do worse in each of the three tests; they are in
[`validation/model-comparison.json`](validation/model-comparison.json) and on the page "Validation".

Against the tool that exists, on molecules neither has an advantage on:
[Auto-MartiniM3](https://github.com/Martini-Force-Field-Initiative/Automartini_M3) was run as a program on
the 166 molecules of at most 25 heavy atoms of a library Barback never saw (M3-Bible; in none of its models)
and gave a model for 154. On those 154 it has the published mapping for 36.4 % of molecules and the
published atoms and type for 17.2 % of beads; Barback 72.7 % and 54.2 %. Over all 166, with no model counted
as nothing found, 33.7 % and 15.4 % against 70.5 % and 52.5 %.

On Barback's own library the same tool was run on the molecules of at most 25 heavy atoms and gave a
model for 171 of 284. On those 171 it has the published mapping for 26.3 % of molecules and the published
atoms and type for 16.1 % of beads; Barback, with each molecule left out of what it learned from, 76.6 % and
74.2 % (64.3 % and 59.6 % when the similar molecules are left out too). Over all 284, with no model counted
as nothing found, 15.8 % and 8.5 % against 75.7 % and 76.8 %. What is counted is agreement with the published
models: Barback learned from published models and Auto-MartiniM3 works from rules, so this shows how well
each reproduces them, not how well a model simulates. The first screen of the page shows the comparison on
the library Barback never saw; the page "Validation" shows both, the kinds of model that were
tried and the sources, all read from [`validation/`](validation)
(`scripts/compare_automartini.ts`, `scripts/provenance.ts`).

On the way back, against the tool that exists for it: [Backward](https://github.com/Tsjerk/Backward)
(Wassenaar et al., 2014) was run as it is published, with its own relaxation (`initram.sh`, GROMACS 2024.5),
on the eight test molecules of the way back, ten shapes each, from the same beads. It needs a map written for
each molecule; it got one written by one rule in the style of its own maps (each atom between its bead and
the bead beside it), without the hand-written lines on stereocentres and double bonds that its maps can
carry, and a topology from OpenFF Sage 2.1.0 for its relaxation. 79 of 80 runs gave atoms within three
tries. Judged by the same checks as Barback's own atoms: 299 of 586 stereocentres have the right hand
(Barback 610 of 610), 227 of 300 double bonds, amides and acids are on the right side (Barback 300 of 300),
and the heavy atoms are 0.109 nm from the answer (Barback 0.087 nm; root mean square per shape, mean of the
molecules). Backward's bond lengths are the closer ones, 0.006 nm at worst against 0.015 nm, because it ends
with a force-field relaxation. What this shows is what each tool gives from the beads alone: with a map
written by hand for the molecule, Backward can keep the hands too. The numbers are in
[`validation/backward.json`](validation/backward.json) (`scripts/compare_backward.ts`,
`scripts/run_backward.py`). CG2AT2 and cg2all were not run on these molecules: CG2AT2 needs a fragment entry
for each residue and cg2all is for proteins; what each does is in the table on the first screen.

The written files were checked against the sources they came from: 88 of 90 index files hold exactly the
groups of atoms the published ones do, 89 of 89 comparable topologies make exactly the virtual sites the
published ones do, and 180 topologies (90 small molecules, 90 metabolites with a
bead at the centre of a ring) pass `gmx grompp` with no warning. The surfaces agree with `gmx sasa`
to 0.24 % (atoms) and 0.17 % (beads) in the median over 154 structures with the 960 points per sphere the page
uses, and to 0.12 % and 0.08 % with 4,800. Numbers and how they were measured: [`validation/`](validation).

Bond lengths and angles were checked in a run, on one molecule so far: ibuprofen for 4 ns with all its atoms
(OpenFF Sage 2.1.0, TIP3P, 300 K, 1 bar), and twice for 20 ns as beads in the folder Barback writes. With
the topology written from the structure alone the lengths are 0.006 nm from those of the atoms and the
angles 11.9 degrees, with a spread 17.3 degrees too wide, because that topology has no angle terms. With
the topology fitted to the atomistic run (`--trajectory`): 0.000 nm, 0.7 degrees and 0.6 degrees. That
second number says the fit carries over into a run; it is not a test on a run the fit has not seen. Every
term is in [`validation/bonded.json`](validation/bonded.json) (`scripts/check_bonded.ts`).

**It is a first draft of a model, not a finished one.** A bead type that is one level off is common, and the
mapping of a flexible or unusual molecule often needs your judgement. Treat what comes out as the starting
point you would otherwise write by hand, and check it.

## Command line

```sh
npm install && npm run build:node          # once; then bin/barback.mjs is the program
# (or publish to npm first: npm login && npm publish — the `barback` package name is free)
barback cg molecule.pdb                    # atoms -> beads: what the beads are
barback cg molecule.pdb --out model/       # ... and the files with the PDF report
barback cg molecule.pdb --out model/ --run martini_v3.0.0.itp   # ... and model/molecule_martini3_run/: cd there, bash run.sh
barback cg molecule.pdb --trajectory traj.pdb --temperature 300 --out model/   # ... and molecule_cg_measured.itp: lengths, angles, force constants of the atomistic run
barback check system.gro lipid.pdb lipid.map              # beads -> atoms: can the atoms be placed?
barback backmap system.gro lipid.pdb lipid.map --out aa/  # place them, check them, write the folder
```

`--run` takes the Martini 3 particle file, which is 16 MB and so not shipped: `curl -LO
https://raw.githubusercontent.com/marrink-lab/martini-forcefields/784591ebdc91d762ed4df986c4650546c938f776/martini_forcefields/regular/v3.0.0/gmx_files/martini_v3.0.0.itp`
(Apache License 2.0). The page fetches the same file when you press "GROMACS run folder". The run settings are those
of `martini_v3.0_prod.mdp` (20 fs, reaction field with ε_r 15, 1.1 nm cut-offs, v-rescale, c-rescale), with one
temperature group, 300 K and isotropic pressure; the folder's README lists them. The folder was run in GROMACS
2024.5 for ibuprofen, caffeine and ATP, and its energies are the same as with the whole force field file.

`barback <file>` without a command is `barback cg`, as before. Every command takes `--json` (one object on
stdout and nothing else) and `--help`. `backmap` also takes `--target charmm|charmm-gui|amber` (how water and
ions are called, and the cut-offs of the first run), `--temperature <K>` and `--seed <n>` (another start for
the atoms). The exit code is what a job script needs:

| code | meaning |
|---|---|
| 0 | done, and nothing to look at |
| 1 | a wrong call, a file that cannot be read, or nothing could be done |
| 2 | `check`, `backmap`: done and written, but look before you simulate: a check did not pass, one molecule is over a limit by itself, beads are left without atoms, or a file gave trouble |

```text
$ barback backmap public/example/back/* --out atoms/
Barback 0.6.1, beads to atoms. Temperature 300 K, seed 1
...
Molecules
  name  count  atoms each  from
  PS8      40         136  polystyrene8.pdb, polystyrene8.map

Checks of the 5440 atoms that were placed
  ok    Atoms sit where their bead is
        0.011 nm between a bead and the middle of its atoms (root mean square
        over 1160 beads, most 0.067 nm)
  ok    Handedness is kept
        0 of 320 centres with four different neighbours have the wrong hand
  ok    No bond runs through a ring
        0 bonds through 320 rings
  ...
The same checks, molecule by molecule
  name  count  beads  bonds  hands  doubles  threaded  closest  to look at
  PS8      40  0.011  0.001  0/320        -         0    0.143           0
  ...
Next, in the folder of the files, once topol.top is complete
  gmx grompp -f em.mdp -c atoms.gro -p topol.top -o em.tpr
  gmx mdrun -deffnm em
  ...
OK: 5440 atoms placed on 1160 beads, all 6 checks passed.
```

When a molecule is over a limit, the account names it, and the last line says how many there are:

```text
6 molecules to look at, the worst first
  PS8 3 (residue 3, from atom 273): 1 centre with the wrong hand, 1 bond through
    a ring, an atom 0.092 nm from another, its beads 0.174 nm off, its bonds
    0.010 nm off
  ...
LOOK: 816 atoms placed on 174 beads, but 4 of 6 checks did not pass and 6 molecules need a look.
```

With `--json` the same is under `molecules`: `kinds` (the rows), `flagged` (the molecules to look at, at most
50, each with `name`, `number`, `atom`, `residues` and only the numbers that are over a limit) and
`flaggedInAll`. Lengths are nm. Since 0.4.0 a molecule that is over a limit by itself is enough for `LOOK` and
exit code 2, also when the root mean square over the whole system is within the limit.

The page, the command line and the MCP server take their words and their verdict from one file
(`src/lib/backmap/summary.ts`), so they cannot say different things.

## With an assistant (MCP)

```jsonc
// Claude Desktop: claude_desktop_config.json, or `claude mcp add` for Claude Code
{
  "mcpServers": {
    "barback": { "command": "node", "args": ["/path/to/barback/bin/barback-mcp.mjs"] }
  }
}
```

Six tools. Atoms to beads: `map_to_martini`, `write_martini_files`, `find_published_model`,
`explain_bead_type`. Beads to atoms: `check_backmap_files` (a look only) and `backmap_to_atoms`, which places
and checks the atoms and writes the folder only when it is given one (`out`).

## Build it yourself

```sh
npm install
npm test          # 743 tests; ten of them call Python (pypdf to read a PDF back, PyTorch and
                  # scikit-learn for the models, RDKit for the library) and are skipped by name
                  # where it lacks them: BARBACK_PYTHON=/path/to/python npm test
npm run build     # the page, into dist/
npm run build:node
```

The library of published models is built from the sources below with
`python scripts/build_library.py --sm <M3-Small-Molecules> --met <M3-Metabolome> --ff <martini-forcefields> --lip <M3_Ionizable_Lipids> --ste <M3-Steroid-Hormones> --aa <vermouth-martinize> --out src/data/library.json`,
the mapping network with `npx vite-node scripts/export_mappings.ts -- mappings.json` followed by
`python scripts/train_mapnet.py mappings.json --out src/data/mapnet.json` (PyTorch), the log-linear weights it
is compared with by `npx vite-node scripts/train_mapping.ts`, the free-energy fit with
`npx vite-node scripts/fit_logp.ts`, and the type network with `npx vite-node scripts/export_beads.ts` followed by
`python scripts/train_types.py beads-net.json --freesolv validation/freesolv-beads.json` (PyTorch; the weights ship as int8 and the browser runs them on its own) and
`python scripts/train_trees.py` (scikit-learn; two bytes a node).
The molecules nobody has modelled are made with
`python scripts/make_molecules.py graphs.json --count 3000 --out made.json --sdf <folder>` (RDKit, after
`npx vite-node scripts/export_graphs.ts -- graphs.json`) and checked with
`npx vite-node scripts/check_made.ts -- made.json <folder>`.
`npx vite-node scripts/benchmark.ts` writes the tables above, `npx vite-node scripts/check_guide.ts`
checks every sentence of the bead-type guide against the official interaction table, and
`npx vite-node scripts/check_sites.ts -- --sm <M3-Small-Molecules>` compares the virtual sites with the
published topologies.

Trained models can be kept as files: `python scripts/train_types.py beads.json --out typenet.json --checkpoint typenet.pt`
keeps the exact weights of the network (PyTorch), and
`python scripts/compare_models.py beads.json --save <folder>` keeps the other kinds of model that
`validation/model-comparison.json` compares (scikit-learn, joblib). The page "Validation" shows
`src/data/provenance.json`; `npx vite-node scripts/provenance.ts -- write` writes it again from the shipped
files, and a test fails when it is behind them. The molecule that "How it works" follows step by
step is [`validation/walk.json`](validation/walk.json), what the shipped engine does with aspirin: `npx vite-node
scripts/walk.ts -- write`. The history below it is
[`validation/history.json`](validation/history.json): `npx vite-node scripts/history.ts -- write` reads the three
tests of each released version out of the table in the README of that version's own commit, so the page cannot
claim a number that was never published, and a test fails when its last row and the benchmark files disagree.

## Contact

Need this for larger projects or in a company setting? [Open an issue](https://github.com/strawberryHunter/barback/issues) to get in touch.

## What it is built on

The published Martini 3 models it learns from, all Apache-2.0, are listed with their commits and papers in
[THIRD_PARTY.md](THIRD_PARTY.md). The type network also saw the measured hydration free energies of 471 molecules of
[FreeSolv](https://github.com/MobleyLab/FreeSolv) (CC BY 4.0) as a second target while it was trained. Barback itself is MIT, and its code is its own: no code was taken from any
other mapping tool.

If it is useful in your work, please cite the Martini 3 papers behind the models you used, and
[CITATION.cff](CITATION.cff) for Barback.

## GROMACS run stability (`validation/gromacs-runs.json`)

Every molecule's generated run folder was executed directly in GROMACS (`2024.5-conda_forge`) with energy minimization followed by 20 ps of MD at 20 fs (`scripts/check_gromacs_runs.ts`):

| Molecule | Beads | Charge | Water | Box (nm) | EM Fmax (kJ/mol/nm) | 20 ps MD | LINCS warnings |
|---|---:|---:|---:|---:|---:|---:|---:|
| ATP | 13 | -4 | 981 | 5.00 | 61.4 | ok | 0 |
| Cholesterol | 9 | 0 | 712 | 4.50 | 87 | ok | 0 |
| Caffeine | 7 | 0 | 504 | 4.00 | 56.2 | ok | 0 |
| Ibuprofen | 6 | 0 | 501 | 4.00 | 76.3 | ok | 0 |
| Aspirin | 5 | 0 | 504 | 4.00 | 71.4 | ok | 0 |
