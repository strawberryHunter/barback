# Barback

**Drop an atomistic structure, get a Martini 3 model.** Which atoms become which bead, what type each bead is
and why, the files to run it, a report and a short film — in the browser, with nothing uploaded.
The one request it ever makes is a PubChem lookup of the measured log P, when you press that button.

→ **[Open Barback](https://strawberryhunter.github.io/barback/)**

![ATP: 13 beads, three of them virtual sites, with the checks underneath](docs/screenshot.png)

## What it does

Hand it a PDB, GRO, XYZ, MOL/SDF, MOL2 or Martini ITP file and it will

- **work out the mapping**: all the ways the heavy atoms can be cut into groups of at most four, scored by a
  model fitted on the published Martini 3 mappings, with the probability of every bead, and the next most
  likely ways to cut it beside it;
- **choose the bead types** from two answers: which published beads this one looks like, and a small
  graph network trained on the same library — averaged, or the network alone where no published bead is
  close. Every bead keeps its runners-up and the published beads behind
  each vote, so you can see why and pick another type;
- **recognise a published molecule** and then use the published model instead of guessing;
- **write the files**: a GROMACS index of the mapping, a `.map` for martinize2, a `.itp` with bonds, angles,
  constraints, improper dihedrals, virtual sites and exclusions, and a coarse-grained `.gro`;
- **check the model**: the solvent-accessible surface and the radius of gyration of the atoms against the beads,
  and what is known about how the molecule shares out between oil and water, with the measured octanol-water
  log P looked up at PubChem when you ask for it;
- **say what every type stands for**: a guide to the 844 Martini 3 types — family, level, labels and size —
  with the published beads that carry each one, drawn;
- **explain itself**: a PDF report and a 22–30 s MP4 of the molecule becoming a Martini 3 model;
- **show what it learned from**: a page with the data sets, the trained models that run in the page, and how
  each kind of model tests on molecules it has not seen.

Everything runs in your browser. The same engine runs on the command line and behind an MCP server, so an
assistant can map a molecule while you work.

## How good is it

Measured by leaving molecules out of the library of 345 published models and mapping them again:

| | mapping identical | published beads found | bonds right | type identical | within one level | atoms and type both right |
|---|---|---|---|---|---|---|
| random folds (342 molecules, 1904 beads) | 69.3 % | 85.8 % | 94.2 % | 88.3 % | 95.3 % | 78.4 % |
| the most similar molecules left out | 45.6 % | 64.1 % | 86.5 % | 77.5 % | 89.9 % | 50.4 % |
| 172 molecules from a library it has never seen (547 beads) | 59.3 % | 61.2 % | 82.1 % | 70.4 % | 93.9 % | 43.5 % |

The type is the mean of two answers when a published bead is at least 0.95 like the bead, and the answer of
the network alone when none is. On the random folds the votes alone are right 87.4 % of the time and the
network alone 87.8 %; together 88.3 %. They agree on 91 % of beads, and where they agree the type is right
93.4 % of the time against 36.8 % where they do not — so the page marks the beads the two agree on. Up to
0.2.0 the two were always averaged, which gave 75.7 % and 68.0 % in the second and third row. The 0.95 was
read off these same three tests, so the gain is a little optimistic. Other kinds of model on the same beads
and folds — random forest, extra trees, logistic regression, support vectors, a perceptron, nearest beads —
are in [`validation/model-comparison.json`](validation/model-comparison.json) and on the page "Models and
data": a random forest leads when similar molecules are left out (80.5 %), what the page does leads on the
library it has never seen (70.4 %), and no kind of model leads everywhere.

The written files were checked against the sources they came from: 88 of 90 index files hold exactly the
groups of atoms the published ones do, 89 of 89 comparable topologies make exactly the virtual sites the
published ones do, and 130 topologies pass `gmx grompp` with no warning. The surfaces agree with `gmx sasa`
to 0.12 % (atoms) and 0.08 % (beads) over 154 structures. Numbers and how they were measured: [`validation/`](validation).

**It is a first draft of a model, not a finished one.** A bead type that is one level off is common, and the
mapping of a flexible or unusual molecule often needs your judgement. Treat what comes out as the starting
point you would otherwise write by hand, and check it.

## Command line

```sh
npm install && npm run build:node
node bin/barback.mjs molecule.pdb                 # what the beads are
node bin/barback.mjs molecule.pdb --out model/    # the files and the PDF report
node bin/barback.mjs molecule.pdb --json          # the whole answer as JSON
```

## With an assistant (MCP)

```jsonc
// Claude Desktop: claude_desktop_config.json, or `claude mcp add` for Claude Code
{
  "mcpServers": {
    "barback": { "command": "node", "args": ["/path/to/barback/bin/barback-mcp.mjs"] }
  }
}
```

Four tools: `map_to_martini`, `write_martini_files`, `find_published_model`, `explain_bead_type`. The server
reads what it is handed and writes nothing.

## Build it yourself

```sh
npm install
npm test          # 399 tests; six of them call Python (pypdf to read a PDF back, PyTorch and
                  # scikit-learn for the kept models) and are skipped by name where it lacks
                  # them: BARBACK_PYTHON=/path/to/python npm test
npm run build     # the page, into dist/
npm run build:node
```

The library of published models is built from the sources below with
`python scripts/build_library.py --sm <M3-Small-Molecules> --met <M3-Metabolome> --ff <martini-forcefields> --lip <M3_Ionizable_Lipids> --out src/data/library.json`,
the mapping weights with `npx vite-node scripts/train_mapping.ts`, the free-energy fit with
`npx vite-node scripts/fit_logp.ts`, and the network with `npx vite-node scripts/export_beads.ts` followed by
`python scripts/train_types.py` (PyTorch; the weights ship as int8 and the browser runs them on its own).
`npx vite-node scripts/benchmark.ts` writes the tables above, `npx vite-node scripts/check_guide.ts`
checks every sentence of the bead-type guide against the official interaction table, and
`npx vite-node scripts/check_sites.ts -- --sm <M3-Small-Molecules>` compares the virtual sites with the
published topologies.

Trained models can be kept as files: `python scripts/train_types.py beads.json --out typenet.json --checkpoint typenet.pt`
keeps the exact weights of the network (PyTorch), and
`python scripts/compare_models.py beads.json --save <folder>` keeps the other kinds of model that
`validation/model-comparison.json` compares (scikit-learn, joblib). The page "Models and data" shows
`src/data/provenance.json`; `npx vite-node scripts/provenance.ts -- write` writes it again from the shipped
files, and a test fails when it is behind them.

## What it is built on

The published Martini 3 models it learns from, all Apache-2.0, are listed with their commits and papers in
[THIRD_PARTY.md](THIRD_PARTY.md). Barback itself is MIT, and its code is its own: no code was taken from any
other mapping tool.

If it is useful in your work, please cite the Martini 3 papers behind the models you used, and
[CITATION.cff](CITATION.cff) for Barback.
