import { describe, expect, it } from "vitest";
import { comesFrom, screenOf, SCREENS } from "./turn";

describe("screenOf", () => {
  it("shows the opened molecule in place of the first screen, and every other choice as it is", () => {
    expect(screenOf("molecule", false)).toBe("landing");
    expect(screenOf("molecule", true)).toBe("work");
    expect(screenOf("back", true)).toBe("back");
    expect(screenOf("guide", false)).toBe("guide");
    expect(screenOf("models", false)).toBe("models");
    expect(screenOf("method", true)).toBe("method");
  });
});

describe("comesFrom", () => {
  it("brings a later screen in from the right and an earlier one from the left", () => {
    expect(comesFrom("landing", "models")).toBe("right");
    expect(comesFrom("models", "method")).toBe("right");
    expect(comesFrom("models", "back")).toBe("left");
    expect(comesFrom("landing", "work")).toBe("right");
    expect(comesFrom("work", "landing")).toBe("left");
  });

  it("does not move a screen that stays, and is opposite for the way back", () => {
    for (const a of SCREENS)
      for (const b of SCREENS) {
        const there = comesFrom(a, b);
        const back = comesFrom(b, a);
        expect(there === null).toBe(a === b);
        if (there) expect(back).toBe(there === "right" ? "left" : "right");
      }
  });
});
