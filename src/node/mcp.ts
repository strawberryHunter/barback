/**
 * Barback as an MCP server, so an assistant can map a molecule to Martini 3 beads, and put the atoms back on a system
 * of beads, while it works. It reads what it is given and answers from the same engine as the page. It writes files
 * only into a folder it is told to write to.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { analyze } from "../lib/analyze";
import { keyOf, library, SOURCES } from "../lib/library";
import { examplesOf, type Example } from "../lib/examples";
import { explainType } from "../lib/guide";
import { typedBeads, type TypedBead } from "../lib/typing";
import { TARGETS, type Target } from "../lib/backmap/job";
import { gather, lookAt, placeOn, type Outcome } from "./back";
import { summarize } from "./summary";

let typed: TypedBead[] | null = null;

/** The atoms of a published bead with their hydrogens, such as "CH3 C O". */
function groupOf(example: Example): string {
  const molecule = library().find((m) => keyOf(m) === example.key);
  if (!molecule) throw new Error(`the library has no molecule ${example.key}`);
  return example.atoms.map((a) => `${molecule.chem.atoms[a].el}${molecule.chem.atoms[a].nH ? `H${molecule.chem.atoms[a].nH > 1 ? molecule.chem.atoms[a].nH : ""}` : ""}`).join(" ");
}

function read(args: { text?: string; path?: string; filename?: string }): { text: string; name: string } {
  if (args.text && args.path) throw new Error("give either the text of the structure or a path, not both");
  if (args.path) return { text: readFileSync(args.path, "utf8"), name: args.path };
  if (!args.text) throw new Error("give the structure: either text (the contents of a PDB, GRO, XYZ, MOL, SDF, MOL2 or ITP file) or path");
  return { text: args.text, name: args.filename ?? "structure.pdb" };
}

const INPUT = {
  text: z.string().optional().describe("the contents of a structure file: PDB, GRO, XYZ, MOL or SDF, MOL2, or a Martini ITP"),
  path: z.string().optional().describe("a path to read the structure from instead of text"),
  filename: z.string().optional().describe("the name of the file, when text is given: it says which format to read"),
  predict: z.boolean().optional().describe("work the mapping out even when the molecule already has a published model, to see what the method would say"),
};

const BACK_INPUT = {
  files: z
    .array(z.object({ name: z.string().describe("the name of the file alone, such as system.gro: it says which format to read"), text: z.string().describe("the contents of the file") }))
    .optional()
    .describe("files handed over as text: the .gro of the beads, and for each molecule a structure with all atoms (.pdb, .gro, .mol2, .sdf), its .map and, if there is one, its .itp"),
  paths: z.array(z.string()).optional().describe("paths of files to read, instead of or besides files"),
  target: z
    .enum(Object.keys(TARGETS) as [Target, ...Target[]])
    .optional()
    .describe("how water and ions are called and the cut-offs of the first run: charmm (CHARMM36 for GROMACS, the default), charmm-gui or amber"),
};

/** The answer of the way back for an assistant: the account a terminal gets, then the same as one JSON object. */
const answerOf = ({ text, result }: Outcome) => [
  { type: "text" as const, text },
  { type: "text" as const, text: JSON.stringify(result, null, 1) },
];

export function createServer(version: string): McpServer {
  const server = new McpServer(
    { name: "barback", version },
    { instructions: "Maps an atomistic molecule to a Martini 3 coarse-grained model: which atoms become which bead, what type each bead is, and the files to run it. Also the way back: puts the atoms on a whole system of Martini beads, checks them, and writes the files for GROMACS." },
  );

  server.registerTool(
    "check_backmap_files",
    {
      title: "Look at the files for the way back",
      description:
        "Reads a Martini bead structure and the molecules that go with it and says, without placing anything, whether the atoms can be put back: what each file was read as, which molecules were found, which beads nobody gave a structure for, which files gave trouble. The verdict is ok, look or nothing.",
      inputSchema: BACK_INPUT,
    },
    async (args) => ({ content: answerOf(lookAt(gather(args.paths ?? [], args.files ?? []), args.target ?? "charmm")) }),
  );

  server.registerTool(
    "backmap_to_atoms",
    {
      title: "Put the atoms back on Martini beads",
      description:
        "Places the atoms of a whole coarse-grained system on its beads and checks them: distance to the beads, bond lengths, handedness, cis and trans, bonds through rings, atoms on top of each other (lengths in nm). Says the same by molecule: a row for each name, then every molecule that is over a limit by itself with its place in atoms.gro. Returns the account and the verdict (ok, look or nothing; look also when one molecule is over a limit); with out it writes atoms.gro, topol.top, em.mdp, relax.mdp, relax.sh and report.txt into that folder.",
      inputSchema: {
        ...BACK_INPUT,
        temperature: z.number().gt(0).lt(2000).optional().describe("temperature of the short first run that relax.mdp describes, in K (default 300)"),
        seed: z.number().int().min(0).optional().describe("a whole number; another one gives another start for the atoms (default 1)"),
        out: z.string().optional().describe("a folder to write the files into; without it nothing is written"),
        include_files: z.boolean().optional().describe("also return the text of every file that was made; atoms.gro is as long as the system has atoms"),
      },
    },
    async (args) => {
      const outcome = placeOn(gather(args.paths ?? [], args.files ?? []), { target: args.target ?? "charmm", temperature: args.temperature ?? 300, seed: args.seed ?? 1 }, args.out ?? "");
      const written = args.include_files ? Object.entries(outcome.files).map(([name, text]) => ({ type: "text" as const, text: `=== ${name} ===\n${text}` })) : [];
      return { content: [...answerOf(outcome), ...written] };
    },
  );

  server.registerTool(
    "map_to_martini",
    {
      title: "Map a molecule to Martini 3",
      description: "Reads an atomistic structure and says which atoms become which bead, what type each bead is and how sure that is, with the surface, the radius of gyration and the partitioning. Recognises a molecule that already has a published Martini 3 model.",
      inputSchema: INPUT,
    },
    async (args) => {
      const { text, name } = read(args);
      const summary = summarize(analyze(text, name, { predict: args.predict }));
      return { content: [{ type: "text", text: JSON.stringify(summary, null, 1) }] };
    },
  );

  server.registerTool(
    "write_martini_files",
    {
      title: "Write the Martini 3 files",
      description: "The same mapping as map_to_martini, but returns the files themselves: the GROMACS index of the mapping, the martinize-style .map, the topology .itp and the coarse-grained .gro.",
      inputSchema: INPUT,
    },
    async (args) => {
      const { text, name } = read(args);
      const analysis = analyze(text, name, { predict: args.predict });
      const out = analysis.molecules
        .filter((m) => m.files)
        .map((m) => `=== ${m.name} mapping.ndx ===\n${m.files!.ndx}\n=== ${m.name} mapping.map ===\n${m.files!.map}\n=== ${m.name} topology.itp ===\n${m.files!.itp}\n=== ${m.name} beads.gro ===\n${m.files!.gro}`);
      if (!out.length) throw new Error("no files were written: the structure holds no positions, so there is nothing to map onto");
      return { content: [{ type: "text", text: out.join("\n") }] };
    },
  );

  server.registerTool(
    "find_published_model",
    {
      title: "Find a published Martini 3 model",
      description: "Searches the published Martini 3 models that ship with Barback by name, residue name or SMILES.",
      inputSchema: { query: z.string().describe("part of a name, a residue name such as ENAPH, or a SMILES") },
    },
    async ({ query }) => {
      const needle = query.trim().toLowerCase();
      if (!needle) throw new Error("give something to search for");
      const hits = library()
        .filter((m) => m.id.toLowerCase().includes(needle) || m.name.toLowerCase().includes(needle) || m.smiles.toLowerCase() === needle)
        .slice(0, 20)
        .map((m) => ({
          id: m.id,
          name: m.name,
          smiles: m.smiles,
          beads: m.beads.map((b) => `${b.type}(${b.atoms.length || "ring centre"})`),
          source: SOURCES[m.src].cite,
          doi: SOURCES[m.src].doi,
          logPmeasured: m.logPexp ?? null,
          transferkJmol: m.dGcg ?? null,
        }));
      return { content: [{ type: "text", text: hits.length ? JSON.stringify(hits, null, 1) : `no published model holds "${query}" (${library().length} models searched)` }] };
    },
  );

  server.registerTool(
    "explain_bead_type",
    {
      title: "Explain a Martini 3 bead type",
      description: "Reads a bead type such as SN4a or TC5e and says what its size, family, level and labels mean, how strongly water and oil hold it, and which chemical groups of the published models have it.",
      inputSchema: { type: z.string().describe("a Martini 3 bead type, for example P4, SN4a, TC5e or Q5n") },
    },
    async ({ type }) => {
      const { size, family, level, labels } = explainType(type.trim());
      typed ??= typedBeads(library());
      const examples = examplesOf(type.trim(), typed, library());
      return {
        content: [
          {
            type: "text",
            text: [
              type.trim(),
              `size ${size.letter}: ${size.name.toLowerCase()}. ${size.words} Mass ${size.mass} u.`,
              `family ${family.letter}: ${family.name.toLowerCase()}. ${family.words}`,
              `level ${level.id}: ${level.words}`,
              `attraction of a regular ${level.id} bead: ${level.water} kJ/mol with water, ${level.oil} kJ/mol with a carbon chain (C1)`,
              ...labels.map((l) => `label ${l.letter}: ${l.name}. ${l.words}`),
              examples.length ? `published beads of this type (${examples.length} different groups), the most common first:` : "no published model in the library has a bead of this type",
              ...examples.slice(0, 8).map((e) => `  ${groupOf(e)} in ${e.name || e.id}${e.molecules > 1 ? ` and ${e.molecules - 1} more` : ""}`),
            ].join("\n"),
          },
        ],
      };
    },
  );

  return server;
}

/* c8 ignore start */
if (process.argv[1]?.includes("mcp")) {
  const server = createServer(typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0");
  await server.connect(new StdioServerTransport());
}
/* c8 ignore stop */
