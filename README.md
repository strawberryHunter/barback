# BeadLens

**Drop an atomistic structure, get a Martini 3 model.** Which atoms become which bead, what type each bead is
and why, the files to run it, a one-page report and a short film — in the browser, with nothing uploaded.

→ **[Open BeadLens](https://strawberryhunter.github.io/beadlens/)**

![one molecule, six beads](docs/screenshot.png)

## What it does

Hand it a PDB, GRO, XYZ, MOL/SDF, MOL2 or Martini ITP file and it will

- **work out the mapping**: all the ways the heavy atoms can be cut into groups of at most four, scored by a
  model fitted on the published Martini 3 mappings, with the probability of every bead;
- **choose the bead types** by asking which published beads this one looks like, and show that evidence;
- **recognise a published molecule** and then use the published model instead of guessing;
- **write the files**: a GROMACS index of the mapping, a `.map` for martinize2, a `.itp` with bonds, angles,
  constraints, improper dihedrals, virtual sites and exclusions, and a coarse-grained `.gro`;
- **check the model**: the solvent-accessible surface and the radius of gyration of the atoms against the beads,
  and what is known about how the molecule shares out between oil and water;
- **explain itself**: a one-page PDF report and a 22–30 s MP4 of the molecule becoming a Martini 3 model.

Everything runs in your browser. The same engine runs on the command line and behind an MCP server, so an
assistant can map a molecule while you work.

## How good is it

Measured by leaving molecules out of the library of 345 published models (1904 beads) and mapping them again:

| | mapping identical | published beads found | bonds right | type identical | within one level | atoms and type both right |
|---|---|---|---|---|---|---|
| random folds | 69.3 % | 85.6 % | 94.1 % | 87.4 % | 94.4 % | 77.3 % |
| the most similar molecules left out | 45.6 % | 63.9 % | 86.4 % | 72.8 % | 86.0 % | 48.4 % |
| 172 molecules from a library it has never seen | 59.3 % | 61.1 % | 82.0 % | 66.0 % | 89.2 % | 39.9 % |

The written files were checked against the sources they came from: 63 of 64 index files are byte for byte the
published ones, and all 64 topologies pass `gmx grompp` with no warning. The surfaces agree with `gmx sasa`
to 0.12 % (atoms) and 0.08 % (beads) over 154 structures. Numbers and how they were measured: [`validation/`](validation).

**It is a first draft of a model, not a finished one.** A bead type that is one level off is common, and the
mapping of a flexible or unusual molecule often needs your judgement. Treat what comes out as the starting
point you would otherwise write by hand, and check it.

## Command line

```sh
npm install && npm run build:node
node bin/beadlens.mjs molecule.pdb                 # what the beads are
node bin/beadlens.mjs molecule.pdb --out model/    # the files and the PDF report
node bin/beadlens.mjs molecule.pdb --json          # the whole answer as JSON
```

## With an assistant (MCP)

```jsonc
// Claude Desktop: claude_desktop_config.json, or `claude mcp add` for Claude Code
{
  "mcpServers": {
    "beadlens": { "command": "node", "args": ["/path/to/beadlens/bin/beadlens-mcp.mjs"] }
  }
}
```

Four tools: `map_to_martini`, `write_martini_files`, `find_published_model`, `explain_bead_type`. The server
reads what it is handed and writes nothing.

## Build it yourself

```sh
npm install
npm test          # 102 tests; two of them read a PDF back and need a Python with
                  # pypdf: BEADLENS_PYTHON=/path/to/python npm test
npm run build     # the page, into dist/
npm run build:node
```

The library of published models is built from the sources below with
`python scripts/build_library.py --sm <M3-Small-Molecules> --met <M3-Metabolome> --ff <martini-forcefields> --lip <M3_Ionizable_Lipids> --out src/data/library.json`,
the mapping weights with `npx vite-node scripts/train_mapping.ts`, and the free-energy fit with
`npx vite-node scripts/fit_logp.ts`.

## What it is built on

The published Martini 3 models it learns from, all Apache-2.0, are listed with their commits and papers in
[THIRD_PARTY.md](THIRD_PARTY.md). BeadLens itself is MIT, and its code is its own: no code was taken from any
other mapping tool.

If it is useful in your work, please cite the Martini 3 papers behind the models you used, and
[CITATION.cff](CITATION.cff) for BeadLens.
