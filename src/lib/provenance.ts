/**
 * What Barback learned from and what it carries: the data sets, the trained models that ship in the page and the
 * tests of them. Everything that can be counted is read from the shipped files themselves, so that the page that
 * shows it cannot fall behind; scripts/provenance.ts writes the result to src/data/provenance.json, and a test
 * fails when that file no longer matches the files it describes.
 */

export type DataState = "in the models" | "test only" | "held, not used yet";

export interface DataSet {
  name: string;
  url: string;
  licence: string;
  /** What it holds, in a few words and numbers. */
  holds: string;
  state: DataState;
  /** What Barback does with it, or why it does nothing with it yet. */
  use: string;
  commit?: string;
  cite?: string;
}

export interface TrainedModel {
  name: string;
  /** The question it answers for a molecule that is dropped on the page. */
  decides: string;
  kind: string;
  trainedOn: string;
  file: string;
  kB: number;
  /** How well it does where it can be tested. */
  tested: string;
  /** The script that trains it again from the data. */
  script: string;
}

export interface ComparisonRow {
  model: string;
  /** Whether this model is part of the page today. */
  ships: boolean;
  /** Published beads given their published type, % of beads, when the atoms of the bead are given. */
  random: number;
  similar: number;
  other: number | null;
}

export interface Provenance {
  models: TrainedModel[];
  data: DataSet[];
  comparison: { beads: number; molecules: number; types: number; otherBeads: number | null; rows: ComparisonRow[] };
}

export interface Source {
  title: string;
  url: string;
  commit: string;
  licence: string;
  cite: string;
}

export interface Shipped {
  /** src/data/library.json; a bead is its type, its atoms and sometimes a note. A bead without atoms is a site placed from other beads. */
  library: { sources: Record<string, Source>; molecules: { src: string; beads: [string, number[], unknown?][] }[] };
  typenet: { hidden: number; layers: number; networks: unknown[]; types: string[]; trained: { beads: number; molecules: number } };
  weights: { molecules: number; features: Record<string, number> };
  logp: { trained: number; loo: { rmse: number; r2: number } };
  /** The summaries of validation/benchmark-{random,similar,external}.json. */
  benchmark: Record<"random" | "similar" | "external", Record<string, number>>;
  /** validation/model-comparison.json. */
  comparison: { beads: number; molecules: number; types: number; folds: Record<string, Record<string, Record<string, number>>>; "external beads"?: { asked: number } };
  /** The size of each shipped file in kB. */
  kB: Record<"library" | "typenet" | "weights" | "logp", number>;
}

/** What each source of the library is called in a sentence. */
const HOLDS: Record<string, string> = { sm: "small molecules", met: "metabolites", sol: "solvents", lip: "ionizable-lipid fragments" };

/** Data that is on the bench but in no model. Each line was checked at the source on 2026-12-28. */
export const OTHER_DATA: DataSet[] = [
  {
    name: "M3-Bible",
    url: "https://github.com/Martini-Force-Field-Initiative/M3-Bible",
    licence: "none stated",
    commit: "b9f55f2",
    holds: "333 molecules with bead types, 172 of them not in the library (547 beads)",
    state: "test only",
    use: "It has no licence, so nothing of it ships and nothing is trained on it. The 172 molecules are the test on chemistry that no model of Barback has seen.",
  },
  {
    name: "M3-Steroid-Hormones",
    url: "https://github.com/Martini-Force-Field-Initiative/M3-Steroid-Hormones",
    licence: "Apache-2.0",
    commit: "a9e71f2",
    holds: "21 steroid hormones with mappings and bead types",
    state: "held, not used yet",
    use: "Its mappings share atoms between beads by weight and name bead types through macros. The reader for that form is not written yet.",
  },
  {
    name: "M3-Lipid-Parameters",
    url: "https://github.com/Martini-Force-Field-Initiative/M3-Lipid-Parameters",
    licence: "Apache-2.0",
    commit: "2121527",
    holds: "33 topology files of lipids",
    state: "held, not used yet",
    use: "It does not say which atoms a bead stands for, so it cannot teach mapping or types. Its bonds and angles can teach the bonded parameters that Barback writes with fixed values today.",
  },
  {
    name: "FreeSolv",
    url: "https://github.com/MobleyLab/FreeSolv",
    licence: "CC BY 4.0",
    holds: "642 small molecules with measured hydration free energies",
    state: "held, not used yet",
    use: "Martini 3 types are fitted to how a molecule divides between two solvents, not to hydration alone, so these numbers are no labels for bead types. They may serve as an outside check.",
  },
];

/** The three answers of the page and where the benchmark of the shipped code keeps each. */
const SHIPPED: [string, string][] = [
  ["votes of similar published beads", "the same, by the votes alone, %"],
  ["graph neural network", "the same, by the network alone, %"],
  ["votes and network together", "same type for the published atoms, %"],
];

function percent(row: Record<string, number> | undefined, model: string, fold: string): number {
  const value = row?.["same type, %"];
  if (typeof value !== "number") throw new Error(`the comparison of models has no "same type, %" for "${model}" in the ${fold} test`);
  return value;
}

/** The whole account, from the parsed shipped files. Throws when a file lacks what the account needs. */
export function gather(shipped: Shipped): Provenance {
  const { library, typenet, weights, logp, benchmark, comparison, kB } = shipped;
  const withAtoms = (molecules: Shipped["library"]["molecules"]) => molecules.reduce((t, m) => t + m.beads.filter((b) => b[1].length > 0).length, 0);
  const beads = withAtoms(library.molecules);

  const data: DataSet[] = Object.entries(library.sources).map(([key, source]) => {
    const molecules = library.molecules.filter((m) => m.src === key);
    if (molecules.length === 0) throw new Error(`the library names the source "${key}" but holds no molecule of it`);
    const what = HOLDS[key];
    if (!what) throw new Error(`no words for what the source "${key}" holds`);
    return {
      name: source.title,
      url: source.url,
      licence: source.licence,
      commit: source.commit.slice(0, 7),
      cite: source.cite,
      holds: `${molecules.length} ${what} (${withAtoms(molecules)} beads)`,
      state: "in the models",
      use: `Read into the library of published models; the mapping weights and the type network learned from it.${key === "met" ? " The partition estimate is fitted on its simulated transfer free energies." : ""}`,
    };
  });
  const known = new Set(Object.keys(library.sources));
  for (const m of library.molecules) if (!known.has(m.src)) throw new Error(`a molecule of the library comes from "${m.src}", which the library does not describe`);

  const { random, similar, external } = benchmark;
  const models: TrainedModel[] = [
    {
      name: "Library of published models",
      decides: "Whether your molecule already has a published model, and which published beads look like yours.",
      kind: "look-up by graph, and votes of the most similar beads",
      trainedOn: `${library.molecules.length} published models, ${beads} beads`,
      file: "src/data/library.json",
      kB: kB.library,
      tested: `Votes alone name ${random["the same, by the votes alone, %"]} % of beads as published in random folds, ${similar["the same, by the votes alone, %"]} % when similar molecules are left out, ${external["the same, by the votes alone, %"]} % on the other data set.`,
      script: "scripts/build_library.py",
    },
    {
      name: "Mapping weights",
      decides: "Which atoms go together into one bead.",
      kind: `log-linear scoring of every way to cover the molecule, ${Object.keys(weights.features).length} weights`,
      trainedOn: `${weights.molecules} published models`,
      file: "src/data/weights.json",
      kB: kB.weights,
      tested: `The same mapping as published for ${random["same mapping, % of molecules"]} % of molecules in random folds, ${similar["same mapping, % of molecules"]} % when similar molecules are left out, ${external["same mapping, % of molecules"]} % on the other data set.`,
      script: "scripts/train_mapping.ts",
    },
    {
      name: "Type network",
      decides: "The Martini 3 type of each bead.",
      kind: `graph neural network, ${typenet.networks.length} networks of ${typenet.layers} layers of ${typenet.hidden}, ${typenet.types.length} types`,
      trainedOn: `${typenet.trained.beads} beads of ${typenet.trained.molecules} published models`,
      file: "src/data/typenet.json",
      kB: kB.typenet,
      tested: `Names ${random["the same, by the network alone, %"]} % of beads as published in random folds, ${similar["the same, by the network alone, %"]} % when similar molecules are left out, ${external["the same, by the network alone, %"]} % on the other data set.`,
      script: "scripts/train_types.py",
    },
    {
      name: "Partition estimate",
      decides: "The octanol–water transfer free energy that the bead types of a model stand for, before any simulation.",
      kind: "ridge regression on counts of bead types",
      trainedOn: `${logp.trained} metabolite models with simulated transfer free energies`,
      file: "src/data/logp.json",
      kB: kB.logp,
      tested: `Leaving one molecule out: off by ${logp.loo.rmse.toFixed(1)} kJ/mol (root mean square), R² ${logp.loo.r2.toFixed(2)}.`,
      script: "scripts/fit_logp.ts",
    },
  ];

  const folds = comparison.folds;
  for (const fold of ["random", "similar"]) if (!folds[fold]) throw new Error(`the comparison of models has no ${fold} test`);
  const asked = (summary: Record<string, number>, key: string, fold: string): number => {
    if (typeof summary[key] !== "number") throw new Error(`the ${fold} benchmark has no "${key}"`);
    return summary[key];
  };
  const rows: ComparisonRow[] = [
    // the kinds of model that were tried: a copy of the shipped answers in that file, if there is one, is not read
    ...Object.keys(folds.random)
      .filter((model) => !model.includes("% of the training molecules") && !model.endsWith("(ships)"))
      .map((model) => ({
        model,
        ships: false,
        random: percent(folds.random[model], model, "random"),
        similar: percent(folds.similar[model], model, "similar"),
        other: folds.external ? percent(folds.external[model], model, "external") : null,
      })),
    // what the page itself answers, from the benchmark of the code that ships
    ...SHIPPED.map(([model, key]) => ({
      model,
      ships: true,
      random: asked(random, key, "random"),
      similar: asked(similar, key, "similar"),
      other: folds.external ? asked(external, key, "external") : null,
    })),
  ].sort((a, b) => b.similar - a.similar || a.model.localeCompare(b.model));

  return {
    models,
    data: [...data, ...OTHER_DATA],
    comparison: { beads: comparison.beads, molecules: comparison.molecules, types: comparison.types, otherBeads: comparison["external beads"]?.asked ?? null, rows },
  };
}
