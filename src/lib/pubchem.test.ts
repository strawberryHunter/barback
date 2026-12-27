import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cidsOfSearch, lookupLogP, measuredLogP, sameFormula, type Fetcher } from "./pubchem";

// saved answers of the real service, so that no test goes out to the network
const view = JSON.parse(readFileSync("src/lib/__fixtures__/pubchem-logp.json", "utf8")) as unknown;
const props = JSON.parse(readFileSync("src/lib/__fixtures__/pubchem-props.json", "utf8")) as unknown;
const search = { IdentifierList: { CID: [114864, 3672, 39912] } };

/** A fetcher that answers from a table of URL fragments, and counts what it was asked. */
function stub(answers: [RegExp, unknown | { status: number }][]) {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url) => {
    asked.push(url);
    const hit = answers.find(([pattern]) => pattern.test(url));
    if (!hit) throw new Error(`the test has no answer for ${url}`);
    const body = hit[1] as { status?: number };
    if (typeof body?.status === "number") return { ok: false, status: body.status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => hit[1] };
  };
  return { fetcher, asked };
}

describe("pubchem", () => {
  it("reads the compound ids out of a structure search", () => {
    expect(cidsOfSearch(search)).toEqual([114864, 3672, 39912]);
    expect(cidsOfSearch({})).toEqual([]);
  });

  it("keeps only the compounds with the formula asked for, smallest id first", () => {
    expect(sameFormula(props, "C13H18O2").map((c) => c.cid)).toEqual([3672, 39912, 114864]);
    expect(sameFormula(props, "C8H10N4O2")).toEqual([]);
  });

  it("reads the measured values of a record, each with its source, without repeats", () => {
    const values = measuredLogP(view);
    expect(values.map((v) => v.value)).toEqual([3.97, 3.28]); // 3.97 is listed three times, by two names for the same paper
    expect(values[0].reference).toBe("Avdeef A; J Pharm Sci 82: 183-90 (1997)"); // the fullest of the three
    expect(values[1].reference).toBe("");
  });

  it("finds nothing in a record that has no experimental section", () => {
    expect(measuredLogP({ Record: { Section: [{ TOCHeading: "Computed Properties", Section: [{ TOCHeading: "LogP", Information: [{ Value: { Number: [3.5] } }] }] }] } })).toEqual([]);
  });

  it("searches, narrows by formula and returns the first compound that has a value", async () => {
    const { fetcher, asked } = stub([
      [/fastidentity/, search],
      [/property/, props],
      [/pug_view/, view],
    ]);
    const found = await lookupLogP("molfile", "C13H18O2", fetcher);
    expect(found?.cid).toBe(3672);
    expect(found?.title).toBe("Ibuprofen, (+-)-");
    expect(found?.values[0].value).toBe(3.97);
    expect(found?.url).toContain("/compound/3672");
    expect(asked).toHaveLength(3);
    expect(asked[0]).toContain("same_connectivity");
  });

  it("says nothing was found when PubChem does not know the structure", async () => {
    const { fetcher } = stub([[/fastidentity/, { status: 404 }]]);
    expect(await lookupLogP("molfile", "C13H18O2", fetcher)).toBeNull();
  });

  it("fails loudly when PubChem answers with an error", async () => {
    const { fetcher } = stub([[/fastidentity/, { status: 503 }]]);
    await expect(lookupLogP("molfile", "C13H18O2", fetcher)).rejects.toThrow(/PubChem answered 503/);
  });
});
