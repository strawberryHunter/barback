import { describe, expect, it } from "vitest";
import reference from "./__fixtures__/rdkit-perception.json";
import { library } from "./library";
import { perceive } from "./perceive";
import type { Bond } from "./graph";

const mol = (atoms: string, bonds: Bond[]) =>
  perceive({ atoms: atoms.split(" ").map((t) => ({ el: t.replace(/\d+$/, ""), nH: Number(/\d+$/.exec(t)?.[0] ?? 0) })), bonds });
const chain = (n: number): Bond[] => Array.from({ length: n - 1 }, (_, i) => [i, i + 1] as Bond);
const ring = (n: number): Bond[] => Array.from({ length: n }, (_, i) => [i, (i + 1) % n] as Bond);
const total = (q: number[]) => q.reduce((a, b) => a + b, 0);

describe("perceive", () => {
  it("equals RDKit on every molecule of the library: elements, hydrogens, charges, aromatic atoms, ring atoms", () => {
    const atoms = reference.atoms as Record<string, string>;
    const lib = library();
    expect(lib.length).toBe(Object.keys(atoms).length);
    const otherResonanceForm: string[] = [];
    for (const m of lib) {
      const c = m.chem;
      const id = `${m.src}:${m.id}`;
      const rdkit = atoms[id].split(" ").sort();
      const mine = c.atoms.map((a, i) => `${a.el}${a.nH}${c.q[i] >= 0 ? "+" : ""}${c.q[i]}${c.aromatic[i] ? "a" : ""}${c.ring[i] ? "r" : ""}`).sort();
      expect(c.open, id).toEqual([]);
      if (mine.join() === rdkit.join()) continue;
      const without = (t: string[]) => t.map((x) => x.replace(/[+-]\d/, "")).sort().join(" ");
      expect(without(mine), `${id} ${m.smiles}`).toBe(without(rdkit));
      expect(total(c.q), id).toBe(rdkit.reduce((t, x) => t + Number(/[+-]\d/.exec(x)![0]), 0));
      otherResonanceForm.push(m.id);
    }
    // the imide anion of the reduced-state flavins: the charge is put on O here and on N in the SMILES
    expect(otherResonanceForm).toEqual(["DFAD", "DFMN", "DRBF"]);
  });
  it("places charges from the hydrogen count", () => {
    expect(mol("C3 C0 O0 O0", [[0, 1], [1, 2], [1, 3]]).q.sort()).toEqual([-1, 0, 0, 0]); // acetate
    expect(total(mol("C3 C0 O0 O1", [[0, 1], [1, 2], [1, 3]]).q)).toBe(0); // acetic acid
    expect(mol("C3 N3", chain(2)).q).toEqual([0, 1]);
    const nitro = mol("C3 N0 O0 O0", [[0, 1], [1, 2], [1, 3]]);
    expect(nitro.q[1]).toBe(1);
    expect(total(nitro.q)).toBe(0);
    const guanidinium = mol("N2 C0 N2 N2", [[0, 1], [1, 2], [1, 3]]);
    expect(total(guanidinium.q)).toBe(1);
    expect(total(mol("O0 P0 O0 O0 O0", [[0, 1], [1, 2], [1, 3], [1, 4]]).q)).toBe(-3); // phosphate
    expect(total(mol("C3 S0 O0 O0 O0", [[0, 1], [1, 2], [1, 3], [1, 4]]).q)).toBe(-1); // mesylate
    expect(total(mol("C3 S0 O0 C3", [[0, 1], [1, 2], [1, 3]]).q)).toBe(0); // dimethyl sulfoxide
    expect(total(mol("C3 S0 C3 C3", [[0, 1], [1, 2], [1, 3]]).q)).toBe(1); // sulfonium
  });
  it("handles aromatic nitrogen in its charge states", () => {
    expect(mol("C1 C1 C1 C1 C1 N0", ring(6)).aromatic.every(Boolean)).toBe(true); // pyridine
    const pyridinium = mol("C1 C1 C1 C1 C1 N1", ring(6));
    expect(pyridinium.q[5]).toBe(1);
    expect(pyridinium.aromatic.every(Boolean)).toBe(true);
    const oxide = mol("C1 C1 C1 C1 C1 N0 O0", [...ring(6), [5, 6]]);
    expect([oxide.q[5], oxide.q[6]]).toEqual([1, -1]);
    const imidazolium = mol("C1 N1 C1 C1 N1", ring(5));
    expect(total(imidazolium.q)).toBe(1);
    expect(mol("C1 C1 C1 C1 N1", ring(5)).aromatic.every(Boolean)).toBe(true); // pyrrole
    expect(mol("C1 C1 C1 C1 C2", ring(5)).aromatic.some(Boolean)).toBe(false); // cyclopentadiene
  });
  it("counts fused systems as a whole", () => {
    const azulene = mol(["C1 C1 C1 C0", "C1 C1 C1 C1 C1 C0"].join(" "), [...ring(10), [3, 9]]);
    expect(azulene.aromatic.every(Boolean)).toBe(true);
    const quinone = mol("C0 C1 C1 C0 C1 C1 O0 O0", [...ring(6), [0, 6], [3, 7]]);
    expect(quinone.aromatic.some(Boolean)).toBe(false);
    expect(quinone.q.every((x) => x === 0)).toBe(true);
  });
  it("reports atoms whose valence is not satisfied", () => {
    expect(mol("C0 C0", chain(2)).open.length).toBeGreaterThan(0); // two bare carbons: hydrogens missing
    expect(mol("C3 C1", chain(2)).open).toEqual([1]);
  });
  it("gives a triple bond and a cumulated system", () => {
    expect(mol("C3 C0 N0", chain(3)).order).toEqual([1, 3]);
    expect(mol("C2 C0 C2", chain(3)).order).toEqual([2, 2]);
  });
});
