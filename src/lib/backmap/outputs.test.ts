import { describe, expect, it } from "vitest";
import type { Parts } from "./inputs";
import { relaxFiles, topologyText } from "./outputs";

const parts = (molecules: string[], more: Partial<Parts> = {}): Parts => ({ molecules, hasDefaults: false, hasTypes: false, isSystem: false, ...more });
const LINES: [string, number][] = [["DPPC", 128], ["SOL", 9832]];

describe("topologyText", () => {
  it("lists the molecules in their order", () => {
    const { text } = topologyText("a membrane\nof DPPC", LINES, [{ name: "dppc.itp", parts: parts(["DPPC"]) }]);
    expect(text.slice(text.indexOf("[ system ]"))).toBe("[ system ]\na membrane of DPPC\n\n[ molecules ]\nDPPC  128\nSOL   9832\n");
  });
  it("includes the topologies given and says what is left to the person", () => {
    const { text, includes, open } = topologyText("a membrane", LINES, [{ name: "dppc.itp", parts: parts(["DPPC"]) }, { name: "other.itp", parts: parts(["POPC"]) }]);
    expect(includes).toEqual(["dppc.itp"]);
    expect(open).toEqual(["The force field is missing: the file with [ defaults ] and [ atomtypes ] comes first.", "There is no [ moleculetype ] called SOL yet."]);
    expect(text).toContain('\n; #include "your-force-field.ff/forcefield.itp"\n#include "dppc.itp"\n; #include "the file with the [ moleculetype ] SOL"\n');
    expect(text).toContain("\n;   There is no [ moleculetype ] called SOL yet.\n");
  });
  it("is complete when the files hold everything: the force field first, then types, then molecules", () => {
    const given = [{ name: "tip3p.itp", parts: parts(["SOL"]) }, { name: "dppc.itp", parts: parts(["DPPC"], { hasTypes: true }) }, { name: "forcefield.itp", parts: parts([], { hasDefaults: true, hasTypes: true }) }];
    const { text, includes, open } = topologyText("a membrane", LINES, given);
    expect(includes).toEqual(["forcefield.itp", "dppc.itp", "tip3p.itp"]);
    expect(open).toEqual([]);
    expect(text).not.toContain("Still to do");
    expect(text).not.toContain("your-force-field");
  });
  it("does not include the topology of a whole system", () => {
    const { includes, open } = topologyText("a membrane", LINES, [{ name: "old.top", parts: parts(["DPPC", "SOL"], { hasDefaults: true, isSystem: true }) }]);
    expect(includes).toEqual([]);
    expect(open[1]).toBe("old.top holds DPPC, but it is the topology of a whole system. Put the [ moleculetype ] of DPPC into an .itp file of its own.");
  });
  it("warns when two files hold types next to a molecule", () => {
    const given = [{ name: "a.itp", parts: parts(["DPPC"], { hasTypes: true }) }, { name: "b.itp", parts: parts(["SOL"], { hasTypes: true }) }];
    expect(topologyText("a membrane", LINES, given).open[1]).toContain("a.itp and b.itp hold types of atoms next to a molecule.");
  });
});

describe("relaxFiles", () => {
  it("writes a minimization, a short run and a script for both", () => {
    const files = relaxFiles("charmm", 310);
    expect(Object.keys(files)).toEqual(["em.mdp", "relax.mdp", "relax.sh"]);
    expect(files["em.mdp"]).toMatch(/^integrator +\= steep$/m);
    expect(files["relax.mdp"]).toMatch(/^ref-t +\= 310$/m);
    expect(files["relax.mdp"]).toMatch(/^dt +\= 0\.001$/m);
    expect(files["relax.sh"]).toContain("gmx grompp -f em.mdp -c atoms.gro -p topol.top -o em.tpr");
  });
  it("uses the cut-offs of the force field's family, nm", () => {
    expect(relaxFiles("charmm", 300)["em.mdp"]).toMatch(/^vdw-modifier += force-switch\nrvdw-switch += 1\.0\nrvdw += 1\.2$/m);
    expect(relaxFiles("amber", 300)["relax.mdp"]).toMatch(/^rvdw += 1\.0\nDispCorr += EnerPres$/m);
  });
  it("wants a temperature", () => expect(() => relaxFiles("amber", 0)).toThrow("0 K is no temperature for a run."));
});
