import { describe, expect, it } from "vitest";
import written from "../src/data/plates.json";
import { plates } from "./plates";

describe("the painted examples", () => {
  it("are what the engine makes of the example files today", () => {
    expect(written).toEqual(plates());
  });
});
