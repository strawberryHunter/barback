# Barback

## Platform
- Browser application (local-first Web Worker + zero-dependency WebGL2 ray-cast 3D viewer, static deployment with no backend server).
- Node.js command-line interface (`barback`, `--json`, exit codes `0 / 1 / 2`).
- Model Context Protocol server (`barback-mcp`, 6 tools for AI-assisted mapping and backmapping).

## Users
Computational chemists, structural biologists, and molecular dynamics researchers working with Martini 3 and GROMACS who currently stitch together separate scripts for ligand mapping, bead typing, virtual sites, runnable box preparation, and atomistic backmapping.

## Product Purpose
Replace a fragmented multi-script Martini 3 workflow with one verifiable local-first instrument that goes both ways: atomistic structures to Martini 3 beads, and coarse-grained systems back to checked atomistic coordinates.

## Positioning
A scientific instrument, not a SaaS marketing site. Every output is traceable to published models, explicit rules, or measured validation files. Known limitations are stated plainly alongside strengths.

## Operating Context
Used alongside GROMACS, `martinize2`, and `insane` on local workstations and HPC clusters. Structure files stay on the user's machine; the only outbound network call is an explicit PubChem lookup when the user searches by name/SMILES or requests experimental log P, plus fetching the Martini 3.0.0 force field file when building a standalone run folder.

## Capabilities and Constraints
- Forward mapping (AA → CG): PDB, GRO, ITP, XYZ, MOL/SDF (including multi-entry batch files up to 50 molecules), and MOL2. Recognises 387 published Martini 3 models; falls back to a graph neural network over all mappings + mean of a graph neural network and randomized decision trees. Writes `.itp`, `.ndx`, `.map`, `.gro`, PDF reports, short MP4 films, `martinize2`/`insane` integration snippets, and runnable GROMACS water-box zip folders.
- Backmapping (CG → AA): Rectangular and triclinic boxes (rhombic dodecahedron, truncated octahedron, hexagonal, arbitrary `.gro` vectors and PDB `CRYST1`). Checks bead offset, bond lengths, chiral handedness, rigid torsions, ring threading (with automatic multi-seed repair), and closest non-bonded contacts.
- Open workings: a "How it works" page follows one real molecule through the engine, step by step with the source file of each (`validation/walk.json`, written by `scripts/walk.ts`), and shows what every released version changed and how the three tests moved, from `validation/history.json` (read out of each version's own README by `scripts/history.ts`).
- Honest constraints: no polarizable water yet; `topol.top` requires the user's atomistic force field and topologies for molecules supplied without an `.itp`; forward benchmark measures agreement with published topologies rather than simulation accuracy.

## Brand Commitments
- Direct, precise technical English with no hype or decorative filler.
- Tabular figures, clear units (nm, kJ/mol, fs, ps, K), and honest reporting of where competing tools do better (for example, Backward's relaxed bond lengths).
- Reproducibility over spectacle: the browser, CLI, and MCP server share one engine and one summary formatter.

## Evidence on Hand
- Forward vs Auto-MartiniM3 on 154 unseen molecules (`M3-Bible`): 70.8% vs 36.4% exact mapping; 51.2% vs 17.2% atoms + bead type.
- Backmapping vs Backward on 8 test molecules (80 shapes): 100.0% vs 51.0% chirality kept (610/610 vs 299/586); 100.0% vs 75.7% rigid torsions (300/300 vs 227/300); 0.087 nm vs 0.109 nm mean heavy-atom RMSD (Backward bond lengths closer: 0.006 vs 0.015 nm after OpenFF relaxation).
- Surface area vs `gmx sasa` over 90 molecules: 0.24% median difference.
- Direct GROMACS 2024.5 stability verification across 5 diverse molecules (ATP, Cholesterol, Caffeine, Ibuprofen, Aspirin): all converged EM and completed 20 ps MD at 20 fs with 0 LINCS warnings.

## Product Principles
1. Instrument clarity: structure, data, and controls take priority over ornament.
2. Zero decorative noise: remove ambient gradients, filler pills, and editorial affectations that obscure scientific content.
3. First-second credibility: put interactive 3D structure, file drop, and measured benchmarks immediately above the fold.
4. Accessible legibility: keep every UI and body label at or above 16 px with strong ink-on-paper contrast and aligned tabular numerals.
