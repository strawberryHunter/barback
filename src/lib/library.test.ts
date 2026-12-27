import { describe, expect, it } from "vitest";
import { catalogue, keyOf, library, SOURCES, topologyUrl } from "./library";

describe("catalogue", () => {
  it("lists every published model once, by a key of its own", () => {
    const list = catalogue();
    expect(list).toHaveLength(library().length);
    expect(new Set(list.map((e) => e.key)).size).toBe(list.length);
    expect(keyOf({ src: "sm", id: "BENZ" })).toBe("sm:BENZ");
  });
});

describe("topologyUrl", () => {
  it("points at the file as it was when the library was built", () => {
    const url = topologyUrl({ src: "met", file: "a folder/x+y.itp" })!;
    expect(url).toBe(`${SOURCES.met.url}/blob/${SOURCES.met.commit}/a%20folder/x%2By.itp`);
    expect(topologyUrl({ src: "met" })).toBeNull();
  });
});

describe("virtual sites", () => {
  it("are marked where the published topology has them: always for a bead without atoms", () => {
    const beads = library().flatMap((m) => m.beads);
    expect(beads.filter((b) => !b.atoms.length).every((b) => b.site)).toBe(true);
    expect(beads.filter((b) => b.atoms.length && b.site)).toHaveLength(202);
  });
});
