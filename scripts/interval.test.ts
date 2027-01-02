import { describe, expect, it } from "vitest";
import { interval } from "./interval";

const rows = (right: number, n: number, of = 1) => Array.from({ length: n }, (_, k) => ({ right: k < right ? of : 0, of }));

describe("interval", () => {
  it("gives the known interval of 50 right out of 100: 40 to 60 % by the normal approximation", () => {
    const i = interval(rows(50, 100));
    expect(i.value).toBe(50);
    expect(Math.abs(i.low - 40.2)).toBeLessThanOrEqual(1);
    expect(Math.abs(i.high - 59.8)).toBeLessThanOrEqual(1);
  });

  it("does not get narrower when every molecule brings ten beads that are right or wrong together", () => {
    expect(interval(rows(50, 100, 10))).toEqual(interval(rows(50, 100)));
  });

  it("has no width where all are right, and refuses rows that count nothing", () => {
    expect(interval(rows(20, 20))).toEqual({ value: 100, low: 100, high: 100 });
    expect(() => interval([])).toThrow(/count nothing/);
  });
});
