/**
 * Writes the published beads as the graph neural network or decision trees see them.
 *
 *   npx vite-node scripts/export_beads.ts -- beads.json [other.json]         for train_trees.py / compare_models.py
 *   npx vite-node scripts/export_beads.ts -- --net beads.json [other.json]   for train_types.py (physics features)
 *
 * Every bead has its graph (src/lib/typenet.ts), its type, its molecule and a number that beads with the same atoms in
 * the same surroundings have in common, so that a series of nucleotides does not count forty times. Every molecule has
 * the two folds of scripts/benchmark.ts, so that the network can be tested on molecules it has not seen, and says
 * whether that benchmark tests it (`tested`), so that scripts/compare_models.py counts the same beads. With a second
 * file (molecules of another data set in the format of library.json) the beads of its molecules that the library
 * does not hold are written as `external`, picked as scripts/benchmark.ts picks them.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { beadCharges, findPublished } from "../src/lib/automap";
import { library, type LibraryMolecule } from "../src/lib/library";
import { perceive } from "../src/lib/perceive";
import { publishedTiles } from "../src/lib/mapping";
import { ATOM_FEATURES, BOND_KINDS, beadGraph, EXTRA, NET_ATOM_FEATURES, NET_BOND_KINDS, NET_EXTRA, netGraph } from "../src/lib/typenet";
import { atomLabels } from "../src/lib/tiles";
import { profileKey, typedBeads } from "../src/lib/typing";
import { clusters, entriesOf, folds } from "./cv";

const rawArgs = process.argv.slice(2).filter((a) => a !== "--");
const forNet = rawArgs[0] === "--net";
const posArgs = forNet ? rawArgs.slice(1) : rawArgs;
const file = posArgs[0];
if (!file) throw new Error("say where the beads go: npx vite-node scripts/export_beads.ts -- [--net] beads.json");

const atomFeatures = forNet ? NET_ATOM_FEATURES : ATOM_FEATURES;
const bondKinds = forNet ? NET_BOND_KINDS : BOND_KINDS;
const extra = forNet ? NET_EXTRA : EXTRA;
const makeGraph = forNet ? netGraph : beadGraph;

const molecules = library();
const entries = entriesOf(molecules);
const random = folds(entries.map((_, i) => i));
const similar = folds(clusters(entries));
const typed = typedBeads(molecules);
const same = new Map<string, number>();
let next = 0;
const beads = molecules.flatMap((m, molecule) => {
  const tiles = publishedTiles(m);
  const types = m.beads.filter((b) => b.atoms.length).map((b) => b.type);
  const charges = beadCharges(m.chem, tiles);
  const labels = atomLabels(m.chem);
  return tiles.map((tile, k) => {
    const { type, molecule: owner, profile } = typed[next++];
    if (owner !== molecule || type !== types[k]) throw new Error(`${m.id}: bead ${k + 1} is out of step with the beads that vote`);
    const key = profileKey(profile);
    if (!same.has(key)) same.set(key, same.size);
    return { molecule, type, same: same.get(key)!, ...makeGraph(m.chem, tile, charges[k], labels) };
  });
});
if (next !== typed.length) throw new Error(`${next} beads written, ${typed.length} beads vote`);

const other = posArgs[1];
const seen: LibraryMolecule[] = [];
const external = !other
  ? []
  : (JSON.parse(readFileSync(other, "utf8")) as { name: string; atoms: [string, number][]; bonds: [number, number][]; beads: [string, number[]][] }[]).flatMap((x) => {
      const chem = perceive({ atoms: x.atoms.map(([el, nH]) => ({ el, nH })), bonds: x.bonds });
      const m = { ...molecules[0], id: x.name, name: x.name, chem, beads: x.beads.map(([type, atoms]) => ({ type, atoms, w0: [], h0: [], centreOf: [] })) } as LibraryMolecule;
      const tiles = publishedTiles(m);
      if (findPublished(chem, molecules)[0]?.sameHydrogens || findPublished(chem, seen)[0]?.sameHydrogens) return [];
      seen.push(m);
      if (chem.atoms.length < 2 || tiles.some((t) => !t.atoms.length)) return [];
      const types = m.beads.filter((b) => b.atoms.length).map((b) => b.type);
      const charges = beadCharges(chem, tiles);
      const labels = atomLabels(chem);
      const molecule = seen.length - 1;
      return tiles.map((tile, k) => ({ molecule, type: types[k], ...makeGraph(chem, tile, charges[k], labels) }));
    });
writeFileSync(file, `${JSON.stringify({ atomFeatures, bondKinds, extra, molecules: molecules.map((m, i) => ({ id: `${m.src}:${m.id}`, random: random[i], similar: similar[i], tested: entries[i].trainable })), beads, external })}\n`);
if (other) console.log(`${other}: ${external.length} beads of ${new Set(external.map((b) => b.molecule)).size} molecules that the library does not hold`);
console.log(`${file}: ${beads.length} beads of ${molecules.length} molecules, ${same.size} different ones, ${new Set(beads.map((b) => b.type)).size} types, at most ${Math.max(...beads.map((b) => b.atoms.length))} atoms a bead (${forNet ? "net" : "trees"} features: ${atomFeatures.length} atom, ${bondKinds.length} bond, ${extra.length} extra)`);
