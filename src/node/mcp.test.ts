import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

  it("offers the six tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["backmap_to_atoms", "check_backmap_files", "explain_bead_type", "find_published_model", "map_to_martini", "write_martini_files"]);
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

  const BACK = ["polystyrene-melt.gro", "polystyrene8.pdb", "polystyrene8.map"];
  const parts = (result: unknown) => (result as { content: { type: string; text: string }[] }).content.map((c) => c.text);

  it("looks at the files of the way back that it is handed as text, and places nothing", async () => {
    const files = BACK.map((name) => ({ name, text: readFileSync(`public/example/back/${name}`, "utf8") }));
    const [account, json] = parts(await client.callTool({ name: "check_backmap_files", arguments: { files } }));
    expect(account).toContain("OK: atoms can be placed on all 1160 beads (5440 atoms).");
    const result = JSON.parse(json) as { command: string; verdict: string; code: number; atoms: number; files: string[]; checks: unknown[] };
    expect([result.command, result.verdict, result.code, result.atoms, result.files.length, result.checks.length]).toEqual(["check", "ok", 0, 0, 0, 0]);
  }, 60_000);

  it("puts the atoms back and writes the folder it is told to", async () => {
    const out = mkdtempSync(join(tmpdir(), "barback-mcp-"));
    const answer = parts(await client.callTool({ name: "backmap_to_atoms", arguments: { paths: BACK.map((name) => `public/example/back/${name}`), target: "amber", temperature: 310, seed: 2, out } }));
    expect(answer).toHaveLength(2);
    expect(answer[0]).toContain("OK: 5440 atoms placed on 1160 beads");
    const result = JSON.parse(answer[1]) as { verdict: string; code: number; atoms: number; settings: unknown; files: string[]; out: string; checks: { ok: boolean }[]; molecules: { kinds: { name: string; molecules: number }[]; flaggedInAll: number } };
    expect([result.verdict, result.code, result.atoms, result.out]).toEqual(["ok", 0, 5440, out]);
    expect(result.settings).toEqual({ target: "amber", temperatureK: 310, seed: 2 });
    expect(result.checks.length).toBeGreaterThanOrEqual(6);
    expect(answer[0]).toContain("The same checks, molecule by molecule");
    expect([result.molecules.kinds.map(({ name, molecules }) => `${name} ${molecules}`), result.molecules.flaggedInAll]).toEqual([["PS8 40"], 0]);
    expect(readdirSync(out).sort()).toEqual([...result.files].sort());
    expect(result.files).toEqual(expect.arrayContaining(["atoms.gro", "topol.top", "em.mdp", "relax.mdp", "relax.sh", "report.txt"]));
    expect(readFileSync(join(out, "relax.mdp"), "utf8")).toContain("ref-t                    = 310");
    expect(readFileSync(join(out, "report.txt"), "utf8").trimEnd()).toBe(answer[0]);
  }, 60_000);

  it("returns the files as text when asked, and writes nothing without a folder", async () => {
    const before = existsSync("atoms.gro");
    const answer = parts(await client.callTool({ name: "backmap_to_atoms", arguments: { paths: BACK.map((name) => `public/example/back/${name}`), include_files: true } }));
    expect(answer.slice(2).map((text) => text.split("\n")[0])).toEqual(expect.arrayContaining(["=== atoms.gro ===", "=== topol.top ==="]));
    expect(existsSync("atoms.gro")).toBe(before);
  }, 60_000);

  it("refuses a temperature that is none, and says so", async () => {
    const out = await client.callTool({ name: "backmap_to_atoms", arguments: { paths: BACK.map((name) => `public/example/back/${name}`), temperature: -5 } });
    expect((out as { isError?: boolean }).isError).toBe(true);
  });
});
