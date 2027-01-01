import { describe, expect, it } from "vitest";
import { library } from "../src/lib/library";
import { clusters, entriesOf, FOLDS, folds, sameSkeleton } from "./cv";

describe("clusters", () => {
  it("keep one molecule in two charge states together, and two stereoisomers", () => {
    const entries = entriesOf(library());
    const at = (id: string) => entries.findIndex((e) => e.s.id.split(":").pop() === id);
    for (const [a, b] of [["ATP", "ATPH"], ["G6P", "M6P"]]) {
      expect(at(a)).toBeGreaterThanOrEqual(0);
      expect(sameSkeleton(entries[at(a)], entries[at(b)])).toBe(true);
    }
    expect(sameSkeleton(entries[at("ATP")], entries[at("G6P")])).toBe(false);
    const group = clusters(entries);
    entries.forEach((e, i) => entries.slice(0, i).forEach((f, j) => e.s.chem.atoms.length === f.s.chem.atoms.length && sameSkeleton(e, f) && expect(group[i], `${e.s.id} and ${f.s.id}`).toBe(group[j])));
  });
});

describe("folds", () => {
  it("puts a hundred molecules of their own into ten folds of ten", () => {
    const groups = Array.from({ length: 100 }, (_, i) => i);
    const fold = folds(groups);
    expect(fold).toHaveLength(100);
    const size = new Array<number>(FOLDS).fill(0);
    for (const k of fold) size[k]++;
    expect(size).toEqual(new Array<number>(FOLDS).fill(10));
  });

  it("keeps the members of a group in one fold", () => {
    // five groups of four and twenty molecules of their own
    const groups = [...Array.from({ length: 20 }, (_, i) => Math.floor(i / 4)), ...Array.from({ length: 20 }, (_, i) => 100 + i)];
    const fold = folds(groups);
    const where = new Map<number, Set<number>>();
    groups.forEach((g, i) => where.set(g, (where.get(g) ?? new Set()).add(fold[i])));
    for (const [g, ks] of where) expect(ks.size, `group ${g}`).toBe(1);
  });

  it("keeps the folds about equal even when one group is large", () => {
    const groups = [...new Array<number>(30).fill(0), ...Array.from({ length: 70 }, (_, i) => i + 1)];
    const fold = folds(groups);
    const size = new Array<number>(FOLDS).fill(0);
    for (const k of fold) size[k]++;
    // the group of 30 cannot be split, so one fold has at least 30; the other 70 spread over the rest
    expect(Math.max(...size)).toBe(30);
    expect(Math.min(...size)).toBeGreaterThanOrEqual(7);
    expect(size.reduce((t, n) => t + n, 0)).toBe(100);
  });

  it("gives the same folds every time, so a benchmark can be repeated", () => {
    const groups = Array.from({ length: 57 }, (_, i) => i % 13);
    expect(folds(groups)).toEqual(folds(groups));
  });

  it("gives every molecule a fold in range", () => {
    const fold = folds(Array.from({ length: 41 }, (_, i) => i % 7));
    for (const k of fold) {
      expect(Number.isInteger(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThan(FOLDS);
    }
  });
});
