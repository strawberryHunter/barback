/** How Barback is cited, and the papers that the page names. Every DOI was looked up at doi.org on 2027-01-02. */
import history from "../../validation/history.json";

const VERSIONS = history.versions;
/** The version that stands last in validation/history.json, and the day it came out (YYYY-MM-DD). */
export const RELEASE = VERSIONS[VERSIONS.length - 1];
export const YEAR = RELEASE.date.slice(0, 4);

export const CITE = `strawberryHunter. Barback: atomistic structures to Martini 3 models and back, version ${RELEASE.version}; ${YEAR}. https://github.com/strawberryHunter/barback`;

export const BIBTEX = `@software{barback,
  title   = {Barback: atomistic structures to Martini 3 models and back},
  author  = {strawberryHunter},
  version = {${RELEASE.version}},
  year    = {${YEAR}},
  url     = {https://github.com/strawberryHunter/barback}
}`;

export interface Reference {
  text: string;
  doi: string;
  /** what the page takes from it */
  use: string;
}

/** In the order in which a reader needs them: the force field, the models learned from, then the programs compared with. */
export const REFERENCES: readonly Reference[] = [
  { text: "Souza, P. C. T. et al. Martini 3: a general purpose force field for coarse-grained molecular dynamics. Nat. Methods 2021, 18, 382\u2013388.", doi: "10.1038/s41592-021-01098-3", use: "Force field, solvents, amino acids" },
  { text: "Alessandri, R. et al. Martini 3 Coarse-Grained Force Field: Small Molecules. Adv. Theory Simul. 2022, 5, 2100391.", doi: "10.1002/adts.202100391", use: "Published models" },
  { text: "Brasnett, C. et al. Martini 3 Metabolome. J. Chem. Theory Comput. 2026, 22, 5858\u20135866.", doi: "10.1021/acs.jctc.6c00463", use: "Published models, transfer free energies" },
  { text: "Kj\u00f8lbye, L. R. et al. Martini 3 Building Blocks for Lipid Nanoparticle Design. J. Chem. Theory Comput. 2026, 22, 1069\u20131091.", doi: "10.1021/acs.jctc.5c01207", use: "Published models" },
  { text: "Mobley, D. L.; Guthrie, J. P. FreeSolv: a database of experimental and calculated hydration free energies, with input files. J. Comput.-Aided Mol. Des. 2014, 28, 711\u2013720.", doi: "10.1007/s10822-014-9747-x", use: "Helped to train the bead types" },
  { text: "Szczuka, M. et al. Fast Parametrization of Martini3 Models for Fragments and Small Molecules. J. Chem. Theory Comput. 2026, 22, 610\u2013623.", doi: "10.1021/acs.jctc.5c01178", use: "Auto-MartiniM3" },
  { text: "Wassenaar, T. A. et al. Going Backward: A Flexible Geometric Approach to Reverse Transformation from Coarse Grained to Atomistic Models. J. Chem. Theory Comput. 2014, 10, 676\u2013690.", doi: "10.1021/ct400617g", use: "Backward" },
  { text: "Vickery, O. N.; Stansfeld, P. J. CG2AT2: an Enhanced Fragment-Based Approach for Serial Multi-scale Molecular Dynamics Simulations. J. Chem. Theory Comput. 2021, 17, 6472\u20136482.", doi: "10.1021/acs.jctc.1c00295", use: "CG2AT2" },
  { text: "Heo, L.; Feig, M. One bead per residue can describe all-atom protein structures. Structure 2024, 32, 97\u2013111.e6.", doi: "10.1016/j.str.2023.10.013", use: "cg2all" },
];
