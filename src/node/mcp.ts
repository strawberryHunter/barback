/**
 * BeadLens as an MCP server, so an assistant can map a molecule to Martini 3 beads while it works.
 * It reads what it is given, answers from the same engine as the page, and writes nothing anywhere.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { analyze } from "../lib/analyze";
import { library, SOURCES } from "../lib/library";
import { splitType } from "../lib/typing";
import { summarize } from "./summary";

const FAMILY: Record<string, string> = {
  P: "polar, like water and alcohols",
  N: "in between, like ethers, amides and esters",
  C: "apolar, like alkanes and aromatic rings",
  X: "halogen compounds",
  Q: "charged",
  D: "a divalent charged bead",
  W: "water",
};

const LABEL: Record<string, string> = {
  a: "hydrogen bond acceptor",
  d: "hydrogen bond donor",
  e: "electron rich, as in a ring that donates electrons",
  h: "hydrogen bond donor and acceptor",
  n: "no hydrogen bonds",
  p: "polarisable",
  q: "charged",
  r: "ring, with the interactions scaled for one",
  v: "virtual site",
};

const SIZE: Record<string, string> = { R: "regular: about four heavy atoms, mass 72", S: "small: about three heavy atoms, mass 54", T: "tiny: about two heavy atoms, mass 36" };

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

export function createServer(version: string): McpServer {
  const server = new McpServer({ name: "beadlens", version }, { instructions: "Maps an atomistic molecule to a Martini 3 coarse-grained model: which atoms become which bead, what type each bead is, and the files to run it." });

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
      description: "Searches the published Martini 3 models that ship with BeadLens by name, residue name or SMILES.",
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
      description: "Reads a bead type such as SN4a or TC5e and says what its size, family, level and labels mean.",
      inputSchema: { type: z.string().describe("a Martini 3 bead type, for example P4, SN4a, TC5e or Q5n") },
    },
    async ({ type }) => {
      const parsed = splitType(type.trim());
      if (!parsed.family || !FAMILY[parsed.family]) throw new Error(`${type} is not a Martini 3 bead type: the family should be one of P, N, C, X, Q, D or W`);
      const labels = [...(parsed.labels ?? "")].map((l) => `${l}: ${LABEL[l] ?? "no meaning known here"}`);
      return {
        content: [
          {
            type: "text",
            text: [
              `${type}`,
              `size ${parsed.size}: ${SIZE[parsed.size] ?? "unknown"}`,
              `family ${parsed.family}: ${FAMILY[parsed.family]}`,
              parsed.level ? `level ${parsed.level}: the higher the number, the more polar within the family` : "no level",
              ...labels,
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
