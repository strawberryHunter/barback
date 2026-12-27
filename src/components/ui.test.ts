import { describe, expect, it } from "vitest";
import { manyWays } from "./ui";

describe("manyWays", () => {
  it("writes a small count as it is and a big one as a power of ten", () => {
    expect(manyWays(0)).toBe("0");
    expect(manyWays(1430)).toBe("1430");
    expect(manyWays(9999.4)).toBe("9999");
    expect(manyWays(22000)).toBe("2.2 × 10⁴");
    expect(manyWays(1.7e6)).toBe("1.7 × 10⁶");
    expect(manyWays(3e12)).toBe("3.0 × 10¹²");
  });

  it("refuses a count that is not one", () => {
    expect(() => manyWays(-1)).toThrow(/cannot be -1/);
    expect(() => manyWays(NaN)).toThrow();
  });
});
