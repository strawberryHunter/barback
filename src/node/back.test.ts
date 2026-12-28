import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gather, lookAt, placeOn } from "./back";
import { squeezed, withStranger } from "./testing";

const FOLDER = "public/example/back";
const NAMES = ["polystyrene-melt.gro", "polystyrene8.pdb", "polystyrene8.map"];
const paths = NAMES.map((name) => `${FOLDER}/${name}`);

describe("the way back for the command line and the MCP server", () => {
  it("adds a bead nobody knows to a structure, and refuses what is no structure", () => {
    const more = withStranger(readFileSync(paths[0], "utf8")).split("\n");
    expect([Number(more[1]), more[1162].slice(5, 10).trim(), more.length]).toEqual([1161, "XXX", 1165]);
    expect(() => withStranger("nothing\n")).toThrow(/no \.gro file/);
  });

  it("gathers files by name and refuses what it cannot tell apart", () => {
    expect(gather(paths).map(({ name }) => name)).toEqual(NAMES);
    expect(gather([paths[0]], [{ name: "x.map", text: "" }]).map(({ name }) => name)).toEqual(["x.map", NAMES[0]]);
    expect(() => gather([])).toThrow(/no file was given/);
    expect(() => gather(["no/such/file.gro"])).toThrow(/no\/such\/file\.gro cannot be read/);
    expect(() => gather([], [{ name: "folder/system.gro", text: "" }])).toThrow(/without a folder/);
    expect(() => gather([paths[0]], [{ name: NAMES[0], text: "" }])).toThrow(/two files are called polystyrene-melt\.gro/);
  });

  it("looks without placing: every bead of the example is known", () => {
    const { result, text, files } = lookAt(gather(paths), "charmm");
    expect([result.command, result.verdict, result.code, result.atoms, result.left]).toEqual(["check", "ok", 0, 0, 0]);
    expect(result.settings).toEqual({ target: "charmm", temperatureK: null, seed: null });
    expect(result.inputs.map(({ file, as }) => `${file}: ${as}`)).toEqual(["polystyrene-melt.gro: structure of beads, 1160 beads", "polystyrene8.pdb: structure with all atoms, 136 atoms", "polystyrene8.map: map from atoms to beads, 29 beads"]);
    expect(text.split("\n").pop()).toBe("OK: atoms can be placed on all 1160 beads (5440 atoms).");
    expect(files).toEqual({});
    // nothing was placed, so there is nothing to say by molecule
    expect(result.molecules).toBeNull();
    expect(text).not.toContain("molecule by molecule");
  });

  it("places the atoms and writes the folder with its own report", () => {
    const out = mkdtempSync(join(tmpdir(), "barback-back-"));
    const heard: number[] = [];
    const { result, text } = placeOn(gather(paths), { target: "charmm", temperature: 300, seed: 1 }, out, (done) => heard.push(done));
    expect([result.verdict, result.code, result.atoms, result.left, result.out]).toEqual(["ok", 0, 5440, 0, out]);
    expect(result.checks.every(({ ok }) => ok)).toBe(true);
    // the same checks by molecule: one name, 40 chains, none of them over a limit by itself
    expect(result.molecules?.kinds.map(({ name, molecules, flagged }) => [name, molecules, flagged])).toEqual([["PS8", 40, 0]]);
    expect([result.molecules?.flaggedInAll, result.molecules?.flagged]).toEqual([0, []]);
    expect(text).toContain("The same checks, molecule by molecule");
    expect(heard[heard.length - 1]).toBe(1);
    expect(readdirSync(out).sort()).toEqual([...result.files].sort());
    const gro = readFileSync(join(out, "atoms.gro"), "utf8").split("\n");
    expect(Number(gro[1])).toBe(5440);
    expect(gro).toHaveLength(5440 + 4);
    expect(readFileSync(join(out, "report.txt"), "utf8")).toBe(`${text}\n`);
    // the commands the terminal names are the ones in relax.sh
    for (const line of readFileSync(join(out, "relax.sh"), "utf8").split("\n").filter((one) => one.startsWith("gmx "))) expect(text).toContain(line);
    // no line of the account is wider than a terminal, but for the one that carries the folder, a word of its own length
    expect(Math.max(...text.split("\n").filter((line) => !line.includes(out)).map((line) => line.length))).toBeLessThanOrEqual(80);
  }, 60_000);

  it("ends with 2 when a bead is left without atoms, and still writes the rest", () => {
    const out = mkdtempSync(join(tmpdir(), "barback-back-"));
    const given = gather(paths.slice(1), [{ name: NAMES[0], text: withStranger(readFileSync(paths[0], "utf8")) }]);
    expect(lookAt(given, "charmm").result.code).toBe(2);
    const { result, text } = placeOn(given, { target: "charmm", temperature: 300, seed: 1 }, out);
    expect([result.verdict, result.code, result.atoms, result.left]).toEqual(["look", 2, 5440, 1]);
    expect(text).toContain("XXX");
    expect(text.split("\n").pop()).toMatch(/^LOOK: 5440 atoms placed on 1160 beads, but 1 bead is left without atoms\.$/);
    expect(existsSync(join(out, "atoms.gro"))).toBe(true);
  }, 60_000);

  it("squeezes beads into a small box, and refuses a count or a side that is none", () => {
    const tight = squeezed(readFileSync(paths[0], "utf8"), 58, 2).split("\n");
    expect([Number(tight[1]), tight.length, tight[60].trim()]).toEqual([58, 62, "2.00000   2.00000   2.00000"]);
    for (const line of tight.slice(2, 60)) for (const at of [20, 28, 36]) expect(Number(line.slice(at, at + 8))).toBeLessThanOrEqual(2);
    expect(() => squeezed(readFileSync(paths[0], "utf8"), 5000, 2)).toThrow(/cannot keep 5000 beads of a structure with 1160/);
    expect(() => squeezed(readFileSync(paths[0], "utf8"), 58, 0)).toThrow(/side above 0 nm/);
  });

  it("ends with 2 when a molecule is over a limit by itself, and says which one and where", () => {
    // six chains of 29 beads in a box of 2 nm: there is no room for 816 atoms
    const given = gather(paths.slice(1), [{ name: NAMES[0], text: squeezed(readFileSync(paths[0], "utf8"), 6 * 29, 2) }]);
    const { result, text } = placeOn(given, { target: "amber", temperature: 300, seed: 1 });
    expect([result.verdict, result.code, result.atoms, result.left]).toEqual(["look", 2, 816, 0]);
    const list = result.molecules!;
    expect(list.kinds.map(({ name, molecules }) => [name, molecules])).toEqual([["PS8", 6]]);
    expect(list.flaggedInAll).toBeGreaterThan(0);
    expect(list.flaggedInAll).toBe(list.kinds[0].flagged);
    // a chain of 136 atoms is one residue: chain n starts at atom 136 (n - 1) + 1 of atoms.gro
    for (const one of list.flagged) expect([one.name, one.atom, one.residues]).toEqual(["PS8", 136 * (one.number - 1) + 1, [one.number, one.number]]);
    const worst = list.flagged[0];
    expect(text).toContain(list.flaggedInAll === 1 ? "1 molecule to look at" : `${list.flaggedInAll} molecules to look at, the worst first`);
    expect(text).toContain(`  PS8 ${worst.number} (residue ${worst.number}, from atom ${worst.atom}): `);
    expect(text.split("\n").pop()).toMatch(/^LOOK: 816 atoms placed on 174 beads, but .* and [1-6] molecules? needs? a look\.$/);
    // but for the verdict, which is one line whatever it has to say, no line is wider than a terminal
    expect(Math.max(...text.split("\n").slice(0, -1).map((line) => line.length))).toBeLessThanOrEqual(80);
  }, 60_000);

  it("ends with 1 and writes nothing when no bead is known", () => {
    const out = join(mkdtempSync(join(tmpdir(), "barback-back-")), "never");
    const { result, text, files } = placeOn(gather(paths.slice(1)), { target: "charmm", temperature: 300, seed: 1 }, out);
    expect([result.verdict, result.code, result.atoms, result.out]).toEqual(["nothing", 1, 0, null]);
    expect(text.split("\n").pop()).toMatch(/^NOTHING: no atoms can be placed, no structure of beads was given\.$/);
    expect(files).toEqual({});
    expect(existsSync(out)).toBe(false);
    const stray = join(tmpdir(), "barback-not-a-structure.gro");
    writeFileSync(stray, "nothing\n");
    expect(lookAt(gather([stray]), "amber").result.code).toBe(1);
  });
});
