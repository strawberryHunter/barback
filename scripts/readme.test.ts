import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const README = read("README.md").replace(/\s+/g, " ");
const summary = (name: string) => JSON.parse(read(`validation/benchmark-${name}.json`)).summary as Record<string, number>;

describe("the numbers in the running text of the README", () => {
  it("says what the network and the trees do alone, as the benchmarks have it", () => {
    const alone = ["random", "similar", "external"].map((name) => `${summary(name)["the same, by the network alone, %"]} % and ${summary(name)["the same, by the trees alone, %"]} %`);
    expect(README).toContain(`right ${alone[0]} of the time in the first row, ${alone[1]} in the second, ${alone[2]} in the third`);
    const random = summary("random");
    expect(README).toContain(`they agree on ${random["network and trees agree, % of beads"]} % of beads; there the type is right ${random["same type where they agree, %"]} % of the time, against ${random["same type where they do not, %"]} % where they do not`);
  });

  it("gives Auto-MartiniM3 and Barback the numbers of the same molecules", () => {
    const { random, similar, unseen } = JSON.parse(read("validation/automartini.json"));
    const pair = (test: Record<string, Record<string, Record<string, number>>>, part: "where Auto-MartiniM3 gave a model" | "all molecules of at most 25 heavy atoms", ours: boolean) => {
      const found = Object.entries(test[part]).find(([name]) => name.startsWith(ours ? "Barback" : "Auto-MartiniM3"));
      if (!found) throw new Error(`validation/automartini.json: no row for ${ours ? "Barback" : "Auto-MartiniM3"} in "${part}"`);
      return [found[1]["same mapping, % of molecules"], found[1]["atoms and type both right, % of beads"]];
    };
    const both = "where Auto-MartiniM3 gave a model";
    const all = "all molecules of at most 25 heavy atoms";
    const say = ([a, b]: number[]) => `${a} % and ${b} %`;
    expect(README).toContain(`Barback ${say(pair(unseen, both, true))}. Over all 166, with no model counted as nothing found, ${say(pair(unseen, all, false))} against ${say(pair(unseen, all, true))}`);
    expect(README).toContain(`left out of what it learned from, ${say(pair(random, both, true))} (${say(pair(similar, both, true))} when`);
    expect(README).toContain(`Over all 284, with no model counted as nothing found, ${say(pair(random, all, false))} against ${say(pair(random, all, true))}`);
  });
});
