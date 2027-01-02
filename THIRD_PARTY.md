# What Barback is built on

Barback ships a library of published Martini 3 models (`src/data/library.json`) that it learns from and
compares against. Each model stays the work of the people who published it; this is where each one comes from.
All six sources are under the Apache License 2.0, a copy of which is in [`licences/Apache-2.0.txt`](licences/Apache-2.0.txt).

| In Barback | Source | Commit | Licence | Paper |
|---|---|---|---|---|
| 90 small molecules (`sm:`) | [M3-Small-Molecules](https://github.com/Martini-Force-Field-Initiative/M3-Small-Molecules) | `9a630c1` | Apache-2.0 | R. Alessandri et al., *Adv. Theory Simul.* **2022**, 5, 2100391 · [doi](https://doi.org/10.1002/adts.202100391) |
| 178 metabolites (`met:`) | [M3-Metabolome](https://github.com/Martini-Force-Field-Initiative/M3-Metabolome) | `b970fd1` | Apache-2.0 | C. Brasnett et al., *J. Chem. Theory Comput.* **2026**, 22, 5858 · [doi](https://doi.org/10.1021/acs.jctc.6c00463) |
| 52 solvents (`sol:`) | [martini-forcefields](https://github.com/marrink-lab/martini-forcefields) | `784591e` | Apache-2.0 | P. C. T. Souza et al., *Nat. Methods* **2021**, 18, 382 · [doi](https://doi.org/10.1038/s41592-021-01098-3) |
| 25 ionizable-lipid fragments (`lip:`) | [M3_Ionizable_Lipids](https://github.com/Martini-Force-Field-Initiative/M3_Ionizable_Lipids) | `eae5060` | Apache-2.0 | L. R. Kjølbye et al., *J. Chem. Theory Comput.* **2026**, 22, 1069 · [doi](https://doi.org/10.1021/acs.jctc.5c01207) |
| 18 steroid hormones (`ste:`) | [M3-Steroid-Hormones](https://github.com/Martini-Force-Field-Initiative/M3-Steroid-Hormones) | `a9e71f2` | Apache-2.0 | T. Z. Madaloz et al., *J. Chem. Inf. Model.* **2026** · [doi](https://doi.org/10.1021/acs.jcim.6c03293) |
| 24 amino acids, each between two glycines (`aa:`) | [vermouth-martinize](https://github.com/marrink-lab/vermouth-martinize) | `57d0b31` | Apache-2.0 | P. C. T. Souza et al., *Nat. Methods* **2021**, 18, 382 · [doi](https://doi.org/10.1038/s41592-021-01098-3) |

What is taken from each source: the atoms and bonds of every molecule, which atoms each bead holds, the bead
types, and — for the metabolites — the simulated transfer free energies, the measured log P values and the
published surfaces. The steroid mappings leave some heavy atoms out; each of those is given to the bead that holds
most of its neighbours, and marked. The SMILES of the steroids (`scripts/steroids.tsv`) are those of the PDB chemical
component dictionary. No force-field code and no simulation output is redistributed.

## Data that helped in training

The type network (`src/data/typenet.json`) was trained with a second, lighter target beside the published bead
types: the measured hydration free energies (kcal/mol) of 471 molecules of
[FreeSolv](https://github.com/MobleyLab/FreeSolv) (D. L. Mobley and J. P. Guthrie, *J. Comput.-Aided Mol. Des.*
**2014**, 28, 711 · [doi](https://doi.org/10.1007/s10822-014-9747-x)), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The molecules were divided into beads for this purpose.
`validation/freesolv-beads.json` holds them in that form, so that the network can be trained again: the identifier,
the name and the measured value of each molecule are those of FreeSolv, the beads and their features were added. That
file is under CC BY 4.0 like its source.

## Example files

`public/example/ENAPH.pdb` is the atomistic 1-ethylnaphthalene structure from M3-Small-Molecules (Apache-2.0,
same commit as above). The other examples -- `ibuprofen.pdb`, `caffeine.pdb` and `ATP.pdb` -- were built for
Barback from their SMILES with RDKit 2026.09.3 and relaxed with MMFF94.

## Libraries

| Package | Licence | What for |
|---|---|---|
| react, react-dom | MIT | the page |
| tailwindcss, postcss, autoprefixer | MIT | its styling |
| lucide-react | ISC | its icons |
| @fontsource/ibm-plex-sans, @fontsource/ibm-plex-mono | OFL-1.1 | its text, and its code and figures |
| @fontsource/stix-two-text | OFL-1.1 | its headings and captions |
| vite, @vitejs/plugin-react, vite-node, vitest | MIT | building and testing |
| typescript | Apache-2.0 | the language |
| mp4-muxer | MIT | the MP4 container the film is written into |
| @modelcontextprotocol/sdk, zod | MIT | the MCP server |

The PDF writer, the zip writer, the surface calculation, the mapping model and everything else in `src/lib`
were written for Barback.
