import { describe, expect, it } from "vitest";
import { library } from "./library";
import { perceive, type Chem } from "./perceive";
import { atomLabels } from "./tiles";

/** The same molecule with its atoms numbered backwards, and where each new number sat before. */
function backwards(chem: Chem) {
  const order = chem.atoms.map((_, i) => chem.atoms.length - 1 - i);
  const place = new Map(order.map((a, i) => [a, i]));
  const turned = perceive({
    atoms: order.map((a) => ({ el: chem.atoms[a].el, nH: chem.atoms[a].nH, q: chem.q[a] })),
    bonds: chem.bonds.map(([a, b]) => [place.get(a)!, place.get(b)!] as [number, number]),
  });
  return { turned, at: (i: number) => order[i] };
}

describe("atomLabels", () => {
  it("does not depend on the order the atoms came in, for any published molecule", () => {
    const moved: string[] = [];
    for (const m of library()) {
      const { turned, at } = backwards(m.chem);
      const before = atomLabels(m.chem);
      const after = atomLabels(turned);
      for (const kind of ["fine", "coarse"] as const) {
        const same = after[kind].every((label, i) => label === before[kind][at(i)]);
        if (!same) moved.push(`${m.id} ${kind}`);
      }
    }
    expect(moved).toEqual([]);
  });

  it("shares a charge that the drawing put on one atom of a pair", () => {
    const labelsOf = (id: string) => {
      const m = library().find((x) => x.id === id);
      if (!m) throw new Error(`the library holds no molecule ${id}`);
      return { chem: m.chem, fine: atomLabels(m.chem).fine };
    };

    // nitrobenzene: the two oxygens of the nitro group are the same, whichever of them was drawn with the charge
    const nitro = labelsOf("NIBZ");
    const oxygens = nitro.chem.atoms.flatMap((a, i) => (a.el === "O" ? [nitro.fine[i]] : []));
    expect(oxygens.length).toBe(2);
    expect(new Set(oxygens).size).toBe(1);
    expect(oxygens[0]).toMatch(/m$/);

    // protonated histidine: both nitrogens of the imidazolium carry the charge between them
    const his = labelsOf("GHIPG");
    const ring = his.chem.atoms.flatMap((a, i) => (a.el === "N" && his.chem.aromatic[i] ? [his.fine[i]] : []));
    expect(ring.length).toBe(2);
    expect(new Set(ring).size).toBe(1);
    expect(ring[0]).toMatch(/p$/);

    // a neutral aromatic ring with two nitrogens keeps them apart: there is no charge to share
    const neutral = library().find((m) => m.chem.atoms.some((a, i) => a.el === "N" && m.chem.aromatic[i] && m.chem.atoms.some((b, k) => k !== i && b.el === "N" && m.chem.aromatic[k])) && m.chem.q.every((q) => q === 0));
    if (!neutral) throw new Error("the library holds no neutral aromatic ring with two nitrogens");
    for (const label of atomLabels(neutral.chem).fine) expect(label).not.toMatch(/p$/);
  });
});
