import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createServer } from "./mcp";

/** A real MCP client talking to the real server over a pair of linked transports. */
async function connect(): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([createServer("test").connect(serverSide), client.connect(clientSide)]);
  return client;
}

const text = (result: unknown) => ((result as { content: { type: string; text: string }[] }).content.map((c) => c.text).join("\n"));
let client: Client;

describe("the MCP server", () => {
  beforeAll(async () => {
    client = await connect();
  }, 60_000);

  it("offers the four tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["explain_bead_type", "find_published_model", "map_to_martini", "write_martini_files"]);
    for (const tool of tools) expect(tool.description?.length ?? 0).toBeGreaterThan(40);
  });

  it("maps a molecule it is handed as text", async () => {
    const out = await client.callTool({ name: "map_to_martini", arguments: { text: readFileSync("public/example/ENAPH.pdb", "utf8"), filename: "ENAPH.pdb" } });
    const summary = JSON.parse(text(out)) as { molecules: { name: string; beads: { type: string }[]; origin: string; surfaceAtoms: number }[] };
    expect(summary.molecules).toHaveLength(1);
    expect(summary.molecules[0].name).toBe("1-ethylnaphthalene");
    expect(summary.molecules[0].origin).toBe("published");
    expect(summary.molecules[0].beads.map((b) => b.type)).toEqual(["TC3", "TC5e", "TC5", "TC5e", "TC5", "TC5"]);
    expect(summary.molecules[0].surfaceAtoms).toBeCloseTo(4.2, 1);
  }, 60_000);

  it("writes the files", async () => {
    const out = await client.callTool({ name: "write_martini_files", arguments: { path: "public/example/ENAPH.pdb" } });
    const written = text(out);
    expect(written).toContain("mapping.ndx");
    expect(written).toContain("[ moleculetype ]");
    expect(written).toContain("[ constraints ]");
    expect(written).toContain("ENAPH");
  }, 60_000);

  it("finds a published model and says when there is none", async () => {
    const found = JSON.parse(text(await client.callTool({ name: "find_published_model", arguments: { query: "caffeine" } }))) as { id: string; source: string }[];
    expect(found[0].id).toBe("CAFF");
    expect(found[0].source).toMatch(/Alessandri|Souza|Brasnett|Kj/);
    expect(text(await client.callTool({ name: "find_published_model", arguments: { query: "unobtainium" } }))).toMatch(/no published model/);
  }, 60_000);

  it("explains a bead type and refuses what is not one", async () => {
    const out = text(await client.callTool({ name: "explain_bead_type", arguments: { type: "SN4a" } }));
    expect(out).toContain("small");
    expect(out).toContain("hydrogen bond acceptor");
    const bad = (await client.callTool({ name: "explain_bead_type", arguments: { type: "Z9" } })) as { isError?: boolean; content: { text: string }[] };
    expect(bad.isError).toBe(true);
    expect(text(bad)).toMatch(/not a Martini 3 bead type/);
  }, 60_000);

  it("says plainly when it was given no structure", async () => {
    const out = (await client.callTool({ name: "map_to_martini", arguments: {} })) as { isError?: boolean; content: { text: string }[] };
    expect(out.isError).toBe(true);
    expect(text(out)).toMatch(/give the structure/);
  }, 60_000);
});
