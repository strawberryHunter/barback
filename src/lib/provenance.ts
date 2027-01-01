/**
 * What Barback learned from and what it carries: the data sets, the trained models that ship in the page and the
 * tests of them. Everything that can be counted is read from the shipped files themselves, so that the page that
 * shows it cannot fall behind; scripts/provenance.ts writes the result to src/data/provenance.json, and a test
 * fails when that file no longer matches the files it describes.
 */

export type DataState = "in the models" | "helped in training" | "test only" | "held, not used yet";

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
  /** How many molecules and beads of it are in the library, for a set that is in the models. */
  count?: { molecules: number; beads: number };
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
  /** Whether this model has a say in the types the page gives today. */
  ships: boolean;
  /** Published beads given their published type, % of beads, when the atoms of the bead are given. */
  random: number;
  similar: number;
  other: number | null;
}

/** One count of agreement with the published models, in %: the other tool, and Barback with the molecule left out. */
export interface VersusRow {
  measure: string;
  theirs: number;
  /** Barback, the molecule left out with a random tenth of the library. */
  random: number;
  /** Barback, the molecule left out together with the molecules that are similar to it. */
  similar: number;
}

/** A tool that exists already and Barback, asked for the same published models. */
export interface Versus {
  tool: string;
  url: string;
  /** Where the tool gave a model, and over every molecule it was asked for (no model counted as nothing found). */
  answered: { molecules: number; rows: VersusRow[] };
  all: { molecules: number; rows: VersusRow[] };
  /** The same on molecules of a data set that Barback has in none of its models; null when that was not run. */
  unseen: { answered: { molecules: number; rows: UnseenRow[] }; all: { molecules: number; rows: UnseenRow[] } } | null;
}

export interface UnseenRow {
  measure: string;
  theirs: number;
  /** Barback, trained on its whole library, which holds none of these molecules. */
  ours: number;
}

/** One side of the comparison on the way back, over the test molecules: what came out wrong, and lengths in nm. */
export interface BackSide {
  centres: number;
  flipped: number;
  doubles: number;
  turned: number;
  threaded: number;
  /** How far the heavy atoms are from the answer, root mean square per shape, mean over the molecules, nm. */
  off: number;
  /** The largest error of a bond length, nm. */
  bond: number;
}

/** Another tool that puts atoms back on beads and Barback, given the same beads, from validation/backward.json. */
export interface BackVersus {
  tool: string;
  url: string;
  version: string;
  molecules: number;
  /** Runs asked of the other tool, runs that gave atoms, and how often a run was tried at most. */
  asked: number;
  came: number;
  tries: number;
  /** The force field of the other tool's relaxation. */
  forcefield: string;
  theirs: BackSide;
  ours: BackSide;
}

/** What was checked against GROMACS, against the atoms that went in and against experiment. */
export interface Checks {
  /** Surface area against gmx sasa on the same atoms, difference in %. */
  sasa: { molecules: number; median: number; largest: number };
  /** Atoms put back on beads: what came out wrong, over the test molecules. */
  back: { molecules: number; centres: number; flipped: number; doubles: number; turned: number; threaded: number };
  /** log P against the measured value, root mean square in log units: read off the bead types, and the published simulations. */
  logp: { molecules: number; estimate: number; simulations: number };
  /** How long one molecule takes from atoms to checked model, median in ms, and on which machine. */
  speed: { machine: string; rows: { molecule: string; ms: number }[] };
  /** Bond lengths (nm) and angles (degrees) of a coarse-grained run against the atomistic run of the same molecule: how far off, with the topology as written and with the measured one. Null until it was run. */
  bonded: BondedCheck | null;
  /** Another tool for the way back on the same beads of the same test molecules; null until that was run. */
  backward: BackVersus | null;
}

/** How far a coarse-grained run is from the atomistic one, as means over the molecules: lengths in nm, angles and their spread in degrees. */
export interface BondedCheck {
  molecules: string[];
  plain: Off;
  measured: Off;
}
export interface Off {
  length: number;
  angle: number;
  spread: number;
}

/** The beads of each test that no bead learned from is just like (the same atoms in the same surroundings): how many, and how many of them get their published type, %. */
export type Unlike = Record<"random" | "similar", { beads: number; right: number }> & { other: { beads: number; right: number } | null };

/** How many published models and beads each test asks for, and how many of the models are asked for their mapping. */
export type Asked = Record<"random" | "similar", AskedOf> & { other: AskedOf | null };
export interface AskedOf {
  molecules: number;
  beads: number;
  mappings: number;
}

/** One published model as the test with similar molecules left out saw it: for each bead its atoms, the published type and the type given. */
export interface Example {
  key: string;
  name: string;
  sameMapping: boolean;
  beads: { atoms: number[]; published: string; given: string }[];
}

/**
 * One fifth of the molecules in turn is the test; the settings are chosen on the validation quarters of the rest. How
 * many test molecules get their published mapping from the network, and from the log-linear weights it replaced.
 */
export interface SplitResult {
  molecules: number;
  network: number;
  weights: number;
}

/** What the engine did on molecules that scripts/make_molecules.py made and nobody has modelled. */
export interface MadeCheck {
  molecules: number;
  beads: number;
  /** % of beads the model gives more than half the probability */
  sure: number;
  /** molecules whose files were written, of those tried */
  files: { tried: number; written: number };
  /** molecules where something was wrong: an atom in no bead, a bead too large, an unknown type, an answer that changes with the order of the atoms */
  trouble: number;
  /** the beads the made molecules keep from their published parents, which the mapping network is trained to hold */
  held?: { molecules: number; beads: number };
}

export interface Provenance {
  models: TrainedModel[];
  data: DataSet[];
  comparison: { beads: number; molecules: number; types: number; otherBeads: number | null; rows: ComparisonRow[]; unlike: Unlike };
  asked: Asked;
  example: Example;
  /** Molecules that get the published mapping when left out, %, in the three tests. */
  mapping: { random: number; similar: number; other: number | null };
  /** The mapping network with its settings chosen on validation molecules and tried on test molecules. */
  split: Record<"random" | "similar", SplitResult>;
  /** What happened on made-up molecules, where there is no published answer; null when that check was not run. */
  made: MadeCheck | null;
  against: Versus;
  checks: Checks;
}

type Counts = Record<string, number>;
/** One set of molecules of validation/automartini.json: the count of molecules and one line of counts per tool. */
type VersusSet = Record<string, number | Counts>;

/** The measures of the comparison with the other tool: how the file names each, and how the page does. */
const MEASURES: [string, string][] = [
  ["same mapping, % of molecules", "Molecules with the published mapping"],
  ["atoms and type both right, % of beads", "Beads with the published atoms and type"],
];

export interface Source {
  title: string;
  url: string;
  commit: string;
  licence: string;
  cite: string;
}

/** A test molecule of validation/backward.json as one tool put its atoms back. */
export interface BackRow {
  name: string;
  off: { mean: number };
  bond: number;
  hands: { count: number; wrong: number };
  doubles: { count: number; wrong: number };
  threaded: number;
}

export interface Shipped {
  /** src/data/library.json; a bead is its type, its atoms and sometimes a note. A bead without atoms is a site placed from other beads. */
  library: { sources: Record<string, Source>; molecules: { src: string; id?: string; name?: string; beads: [string, number[], unknown?][] }[] };
  typenet: { hidden: number; layers: number; networks: unknown[]; types: string[]; trained: { beads: number; molecules: number } };
  typetrees: { trees: unknown[]; columns: number[]; types: string[]; trained: { beads: number; molecules: number } };
  mapnet: { hidden: number; layers: number; networks: unknown[]; trained: { molecules: number; made?: number } };
  /** validation/mapping-split.json: training, validation and test molecules for the mapping network. */
  split: Record<"random" | "similar", SplitResult>;
  logp: { trained: number; loo: { rmse: number; r2: number } };
  /** The summaries of validation/benchmark-{random,similar,external}.json. */
  benchmark: Record<"random" | "similar" | "external", Record<string, number>>;
  /** The molecules of validation/benchmark-similar.json. */
  similarRows: { id: string; sameMapping: boolean; types: { published: string; given: string }[] }[];
  /** validation/model-comparison.json. */
  comparison: { beads: number; molecules: number; types: number; folds: Record<string, Record<string, Record<string, number>>>; "external beads"?: { asked: number } };
  /** validation/automartini.json: per kind of fold, the two sets of molecules. */
  automartini: Record<"random" | "similar", Record<string, VersusSet>> & { unseen?: Record<string, VersusSet | Counts> };
  /** The summary of validation/sasa.json. */
  sasa: Record<string, { molecules: number; "median % difference": number; "largest % difference": number }>;
  /** The molecules of validation/backmap.json. */
  backmap: { hands: { count: number; wrong: number }; doubles: { count: number; wrong: number }; threaded: number }[];
  /** validation/logp.json. */
  measured: { experiment: { molecules: number; rmse: number }; simulationsAgainstExperiment: { molecules: number; rmse: number } };
  /** validation/timing.json. */
  timing: { machine: string; rows: { molecule: string; medianMs: number }[] };
  /** The molecules of validation/bonded.json, where it exists. */
  bonded?: BondedRun[];
  /** validation/backward.json, where it exists: the other tool's atoms and Barback's own, a line per test molecule. */
  backward?: { tool: string; version: string; tries: number; forcefield: string; runs: { asked: number; came: number }; molecules: BackRow[]; barback: BackRow[] };
  /** validation/made.json, where it exists: the engine on molecules nobody has modelled. */
  made?: {
    made: number;
    beads: number;
    "beads the model is sure of, %": number;
    "kept from the published parents": { molecules: number; beads: number };
    files: { tried: number; written: number };
    trouble: unknown[];
  };
  /** The size of each shipped file in kB. */
  kB: Record<"library" | "typenet" | "typetrees" | "mapnet" | "logp", number>;
}

/** What each source of the library is called in a sentence. */
const HOLDS: Record<string, string> = { sm: "small molecules", met: "metabolites", sol: "solvents", lip: "ionizable-lipid fragments", ste: "steroid hormones", aa: "amino acids, each between two glycines" };

/** Data that gave no bead type and no mapping to any model. Each line was checked at the source on 2026-12-28. */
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
    state: "helped in training",
    use: "While the type network was trained, the measured hydration free energy (kcal/mol) of 471 of its molecules was a second, lighter target beside the published bead types. It is no label for a bead type, and the page does not report it.",
    cite: "D. L. Mobley and J. P. Guthrie, J. Comput.-Aided Mol. Des. 2014, 28, 711",
  },
];

/** The answer the page gives for the type of a bead, as the comparison of models calls it. */
export const ANSWER = "network and trees together";

/** The answers of the shipped code, where its benchmark keeps each, and whether it has a say in the type: the votes are only shown beside it. */
const SHIPPED: [string, string, boolean][] = [
  ["votes of similar published beads", "the same, by the votes alone, %", false],
  ["graph neural network", "the same, by the network alone, %", true],
  ["randomized trees on counts of atoms", "the same, by the trees alone, %", true],
  [ANSWER, "same type for the published atoms, %", true],
];

function percent(row: Record<string, number> | undefined, model: string, fold: string): number {
  const value = row?.["same type, %"];
  if (typeof value !== "number") throw new Error(`the comparison of models has no "same type, %" for "${model}" in the ${fold} test`);
  return value;
}

const AUTOMARTINI = { tool: "Auto-MartiniM3", url: "https://github.com/Martini-Force-Field-Initiative/Automartini_M3" };
const SETS = { answered: "where Auto-MartiniM3 gave a model", all: "all molecules of at most 25 heavy atoms" } as const;

/** Auto-MartiniM3 and Barback on the same molecules, from validation/automartini.json. Throws when a count is missing. */
export function versus(file: Shipped["automartini"]): Versus {
  const set = (fold: "random" | "similar", where: keyof typeof SETS): VersusSet => {
    const found = file[fold]?.[SETS[where]];
    if (!found) throw new Error(`the comparison with ${AUTOMARTINI.tool} has no "${SETS[where]}" in the ${fold} folds`);
    return found;
  };
  const line = (of: VersusSet, starts: string, fold: string): Counts => {
    const key = Object.keys(of).find((k) => k.startsWith(starts));
    const counts = key === undefined ? undefined : of[key];
    if (typeof counts !== "object") throw new Error(`the comparison with ${AUTOMARTINI.tool} has no line of "${starts}" in the ${fold} folds`);
    return counts;
  };
  const value = (counts: Counts, key: string, who: string): number => {
    if (typeof counts[key] !== "number") throw new Error(`the comparison with ${AUTOMARTINI.tool} has no "${key}" for ${who}`);
    return counts[key];
  };
  const part = (where: keyof typeof SETS) => {
    const random = set("random", where);
    const similar = set("similar", where);
    if (typeof random.molecules !== "number" || random.molecules !== similar.molecules) throw new Error(`the two kinds of fold do not count the same molecules ${SETS[where]}`);
    return {
      molecules: random.molecules,
      rows: MEASURES.map(([key, measure]) => ({
        measure,
        theirs: value(line(random, AUTOMARTINI.tool, "random"), key, AUTOMARTINI.tool),
        random: value(line(random, "Barback", "random"), key, "Barback in random folds"),
        similar: value(line(similar, "Barback", "similar"), key, "Barback with similar molecules left out"),
      })),
    };
  };
  const never = (where: keyof typeof SETS) => {
    const found = file.unseen?.[SETS[where]] as VersusSet | undefined;
    if (!found || typeof found.molecules !== "number") throw new Error(`the comparison with ${AUTOMARTINI.tool} on molecules Barback never saw has no "${SETS[where]}"`);
    return {
      molecules: found.molecules,
      rows: MEASURES.map(([key, measure]) => ({ measure, theirs: value(line(found, AUTOMARTINI.tool, "never seen"), key, AUTOMARTINI.tool), ours: value(line(found, "Barback", "never seen"), key, "Barback on molecules it never saw") })),
    };
  };
  return { ...AUTOMARTINI, answered: part("answered"), all: part("all"), unseen: file.unseen ? { answered: never("answered"), all: never("all") } : null };
}

/** One molecule of validation/bonded.json: its name and the two summaries, each a line of numbers by what they say. */
export type BondedRun = { molecule: string } & Record<typeof PLAIN | typeof MEASURED, Record<string, number>>;
const PLAIN = "the model as Barback writes it";
const MEASURED = "with the measured lengths, angles and force constants";
/** The numbers of a summary of validation/bonded.json: how the file starts each name. */
const OFF: [keyof Off, string][] = [
  ["length", "length off, nm"],
  ["angle", "angle off, degrees"],
  ["spread", "spread of the angles off, degrees"],
];

/** The bonded check as means over its molecules, from validation/bonded.json. */
export function bondedOf(runs: BondedRun[]): BondedCheck {
  if (runs.length === 0) throw new Error("the check of bond lengths and angles holds no molecule");
  const mean = (which: typeof PLAIN | typeof MEASURED): Off => {
    const off = { length: 0, angle: 0, spread: 0 };
    for (const [key, starts] of OFF) {
      for (const run of runs) {
        const name = Object.keys(run[which] ?? {}).find((k) => k.startsWith(starts));
        if (name === undefined) throw new Error(`the bonded check of ${run.molecule} has no "${starts}" in "${which}"`);
        off[key] += run[which][name] / runs.length;
      }
    }
    return off;
  };
  return { molecules: runs.map((r) => r.molecule), plain: mean(PLAIN), measured: mean(MEASURED) };
}

const BACKWARD_URL = "https://github.com/Tsjerk/Backward";

/** Backward and Barback on the same beads, from validation/backward.json. Throws when the two do not cover the same molecules. */
export function backVersus(file: NonNullable<Shipped["backward"]>): BackVersus {
  if (file.molecules.length === 0) throw new Error(`the comparison with ${file.tool} on the way back holds no molecule`);
  const theirs = file.molecules.map((m) => m.name).join(", ");
  const ours = file.barback.map((m) => m.name).join(", ");
  if (theirs !== ours) throw new Error(`the comparison with ${file.tool} on the way back has ${file.tool} on "${theirs}" and Barback on "${ours}"`);
  if (file.runs.came > file.runs.asked || file.runs.came <= 0) throw new Error(`${file.tool} is said to have given atoms in ${file.runs.came} of ${file.runs.asked} runs`);
  const side = (rows: BackRow[]): BackSide => ({
    centres: rows.reduce((t, m) => t + m.hands.count, 0),
    flipped: rows.reduce((t, m) => t + m.hands.wrong, 0),
    doubles: rows.reduce((t, m) => t + m.doubles.count, 0),
    turned: rows.reduce((t, m) => t + m.doubles.wrong, 0),
    threaded: rows.reduce((t, m) => t + m.threaded, 0),
    off: Number((rows.reduce((t, m) => t + m.off.mean, 0) / rows.length).toFixed(4)),
    bond: Math.max(...rows.map((m) => m.bond)),
  });
  return { tool: file.tool, url: BACKWARD_URL, version: file.version, molecules: file.molecules.length, asked: file.runs.asked, came: file.runs.came, tries: file.tries, forcefield: file.forcefield, theirs: side(file.molecules), ours: side(file.barback) };
}

/** What was checked outside the published models, from validation/{sasa,backmap,logp,timing,bonded,backward}.json. */
export function checksOf(sasa: Shipped["sasa"], backmap: Shipped["backmap"], measured: Shipped["measured"], timing: Shipped["timing"], bonded?: Shipped["bonded"], backward?: Shipped["backward"]): Checks {
  // the page draws surfaces with 960 points per sphere, on atoms
  const atoms = sasa["aa 960 points"];
  if (!atoms) throw new Error('the surface check has no "aa 960 points"');
  if (backmap.length === 0) throw new Error("the check of atoms put back on beads holds no molecule");
  if (timing.rows.length === 0) throw new Error("the timing holds no molecule");
  if (measured.experiment.molecules !== measured.simulationsAgainstExperiment.molecules) throw new Error("the estimate and the simulations are not compared with experiment on the same molecules");
  const sum = (f: (m: Shipped["backmap"][number]) => number) => backmap.reduce((t, m) => t + f(m), 0);
  return {
    sasa: { molecules: atoms.molecules, median: atoms["median % difference"], largest: atoms["largest % difference"] },
    back: { molecules: backmap.length, centres: sum((m) => m.hands.count), flipped: sum((m) => m.hands.wrong), doubles: sum((m) => m.doubles.count), turned: sum((m) => m.doubles.wrong), threaded: sum((m) => m.threaded) },
    logp: { molecules: measured.experiment.molecules, estimate: measured.experiment.rmse, simulations: measured.simulationsAgainstExperiment.rmse },
    speed: { machine: timing.machine, rows: timing.rows.map((r) => ({ molecule: r.molecule, ms: r.medianMs })) },
    bonded: bonded ? bondedOf(bonded) : null,
    backward: backward ? backVersus(backward) : null,
  };
}

/** How many published models the library holds. */
export const publishedModels = (data: readonly Pick<DataSet, "count">[]): number => data.reduce((t, d) => t + (d.count?.molecules ?? 0), 0);

/** The molecule that the page on the tests is explained with: small, known to everybody, and with one bead that Barback names differently. */
export const EXAMPLE = "sm:CUME";

/** A molecule of the library beside what the test with similar molecules left out answered for it. */
export function exampleOf(key: string, library: Shipped["library"], rows: Shipped["similarRows"]): Example {
  const molecule = library.molecules.find((m) => `${m.src}:${m.id}` === key);
  const row = rows.find((r) => r.id === key);
  if (!molecule || !row) throw new Error(`the example ${key} is not in the ${molecule ? "benchmark" : "library"}`);
  const beads = molecule.beads.filter((b) => b[1].length > 0);
  if (beads.map((b) => b[0]).join() !== row.types.map((t) => t.published).join()) throw new Error(`the benchmark of ${key} was run on other beads than the library has`);
  return { key, name: molecule.name ?? key, sameMapping: row.sameMapping, beads: beads.map((b, k) => ({ atoms: b[1], published: row.types[k].published, given: row.types[k].given })) };
}

const splitOf = ({ molecules, network, weights }: SplitResult): SplitResult => ({ molecules, network, weights });

/** The check on made-up molecules, from validation/made.json. */
export function madeOf(file: NonNullable<Shipped["made"]>): MadeCheck {
  if (!file.made || !file.beads) throw new Error("the check on made-up molecules holds no molecule");
  return {
    molecules: file.made,
    beads: file.beads,
    sure: file["beads the model is sure of, %"],
    files: { tried: file.files.tried, written: file.files.written },
    trouble: file.trouble.length,
    held: file["kept from the published parents"],
  };
}

/** The whole account, from the parsed shipped files. Throws when a file lacks what the account needs. */
export function gather(shipped: Shipped): Provenance {
  const { library, typenet, typetrees, mapnet, logp, benchmark, comparison, kB } = shipped;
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
      count: { molecules: molecules.length, beads: withAtoms(molecules) },
      state: "in the models",
      use: `Read into the library of published models; the mapping network, the type network and the type trees learned from it.${key === "met" ? " The partition estimate is fitted on its simulated transfer free energies." : ""}`,
    };
  });
  const known = new Set(Object.keys(library.sources));
  for (const m of library.molecules) if (!known.has(m.src)) throw new Error(`a molecule of the library comes from "${m.src}", which the library does not describe`);

  const { random, similar, external } = benchmark;
  const models: TrainedModel[] = [
    {
      name: "Library of published models",
      decides: "Whether your molecule already has a published model, and which published beads look like yours.",
      kind: "look-up by graph, and the most similar beads, shown beside the answer",
      trainedOn: `${library.molecules.length} published models, ${beads} beads`,
      file: "src/data/library.json",
      kB: kB.library,
      tested: `Votes alone name ${random["the same, by the votes alone, %"]} % of beads as published in random folds, ${similar["the same, by the votes alone, %"]} % when similar molecules are left out, ${external["the same, by the votes alone, %"]} % on the other data set.`,
      script: "scripts/build_library.py",
    },
    {
      name: "Mapping network",
      decides: "Which atoms go together into one bead.",
      kind: `graph neural network that scores every way to cover the molecule, ${mapnet.networks.length} networks of ${mapnet.layers} layers of ${mapnet.hidden}`,
      trainedOn: mapnet.trained.made ? `${mapnet.trained.molecules} published models and ${mapnet.trained.made} made-up molecules` : `${mapnet.trained.molecules} published models`,
      file: "src/data/mapnet.json",
      kB: kB.mapnet,
      tested: `The same mapping as published for ${random["same mapping, % of molecules"]} % of molecules in random folds, ${similar["same mapping, % of molecules"]} % when similar molecules are left out, ${external["same mapping, % of molecules"]} % on the other data set.`,
      script: "scripts/train_mapnet.py",
    },
    {
      name: "Type network",
      decides: "The Martini 3 type of each bead, with the trees.",
      kind: `graph neural network, ${typenet.networks.length} networks of ${typenet.layers} layers of ${typenet.hidden}, ${typenet.types.length} types`,
      trainedOn: `${typenet.trained.beads} beads of ${typenet.trained.molecules} published models, with the measured hydration free energies of 471 FreeSolv molecules as a second target`,
      file: "src/data/typenet.json",
      kB: kB.typenet,
      tested: `Names ${random["the same, by the network alone, %"]} % of beads as published in random folds, ${similar["the same, by the network alone, %"]} % when similar molecules are left out, ${external["the same, by the network alone, %"]} % on the other data set.`,
      script: "scripts/train_types.py",
    },
    {
      name: "Type trees",
      decides: "The Martini 3 type of each bead, with the network: the page takes the mean of the two.",
      kind: `${typetrees.trees.length} extremely randomized decision trees on ${typetrees.columns.length} counts of atoms in and around the bead, ${typetrees.types.length} types`,
      trainedOn: `${typetrees.trained.beads} beads of ${typetrees.trained.molecules} published models`,
      file: "src/data/typetrees.json",
      kB: kB.typetrees,
      tested: `Names ${random["the same, by the trees alone, %"]} % of beads as published in random folds, ${similar["the same, by the trees alone, %"]} % when similar molecules are left out, ${external["the same, by the trees alone, %"]} % on the other data set.`,
      script: "scripts/train_trees.py",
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
    ...SHIPPED.map(([model, key, ships]) => ({
      model,
      ships,
      random: asked(random, key, "random"),
      similar: asked(similar, key, "similar"),
      other: folds.external ? asked(external, key, "external") : null,
    })),
  ].sort((a, b) => b.similar - a.similar || a.model.localeCompare(b.model));

  const unlike = (summary: Record<string, number>, fold: string) => ({ beads: asked(summary, "beads unlike every bead learned from", fold), right: asked(summary, "same type for those, %", fold) });

  const count = (summary: Record<string, number>, fold: string): AskedOf => ({ molecules: asked(summary, "molecules", fold), beads: asked(summary, "beads", fold), mappings: asked(summary, "molecules asked for their mapping", fold) });

  return {
    models,
    asked: { random: count(random, "random"), similar: count(similar, "similar"), other: folds.external ? count(external, "external") : null },
    example: exampleOf(EXAMPLE, library, shipped.similarRows),
    data: [...data, ...OTHER_DATA],
    comparison: { beads: comparison.beads, molecules: comparison.molecules, types: comparison.types, otherBeads: comparison["external beads"]?.asked ?? null, rows, unlike: { random: unlike(random, "random"), similar: unlike(similar, "similar"), other: folds.external ? unlike(external, "external") : null } },
    mapping: {
      random: asked(random, "same mapping, % of molecules", "random"),
      similar: asked(similar, "same mapping, % of molecules", "similar"),
      other: folds.external ? asked(external, "same mapping, % of molecules", "external") : null,
    },
    split: { random: splitOf(shipped.split.random), similar: splitOf(shipped.split.similar) },
    made: shipped.made ? madeOf(shipped.made) : null,
    against: versus(shipped.automartini),
    checks: checksOf(shipped.sasa, shipped.backmap, shipped.measured, shipped.timing, shipped.bonded, shipped.backward),
  };
}
