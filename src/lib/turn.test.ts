import { describe, expect, it } from "vitest";
import { comesFrom, screenOf, SCREENS, searchOf, titleOf, viewIn } from "./turn";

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

describe("the address of a screen", () => {
  it("gives every page a link that leads back to it", () => {
    for (const s of SCREENS) {
      const view = viewIn(searchOf(s));
      expect(screenOf(view || "molecule", s === "work")).toBe(s);
    }
  });

  it("keeps a link that names its molecule while that molecule is shown, and drops it on other screens", () => {
    expect(searchOf("work", "?example=ATP")).toBe("?example=ATP");
    expect(searchOf("work", "?q=ibuprofen")).toBe("?q=ibuprofen");
    expect(searchOf("work", "?view=models")).toBe("?view=molecule");
    expect(searchOf("models", "?example=ATP")).toBe("?view=models");
    expect(searchOf("landing", "?example=ATP")).toBe("");
  });

  it("takes an unknown page for the first screen", () => {
    expect(viewIn("?view=nothing")).toBe("");
    expect(viewIn("")).toBe("");
    expect(viewIn("?q=aspirin")).toBe("molecule");
  });
});

describe("titleOf", () => {
  it("names the page, and an opened molecule by its name", () => {
    expect(new Set(SCREENS.map((s) => titleOf(s))).size).toBe(SCREENS.length);
    expect(titleOf("work", "ATP")).toBe("ATP | Barback");
    expect(titleOf("engine", "ATP")).toBe("How it works | Barback");
  });
});
