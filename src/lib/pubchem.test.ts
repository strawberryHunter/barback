import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cidOfSdf, cidsOfSearch, fetchStructure, lookupLogP, looksLikeSmiles, measuredLogP, sameFormula, type Fetcher, type TextFetcher } from "./pubchem";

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

describe("a structure by name or by SMILES", () => {
  const SDF = "2244\n  -OEChem-\n\n  1  0  0     0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0\nM  END\n> <PUBCHEM_COMPOUND_CID>\n2244\n\n$$$$\n";
  const TITLE = JSON.stringify({ PropertyTable: { Properties: [{ CID: 2244, Title: "Aspirin" }] } });

  /** Answers by the first pattern that fits the URL: a string is a 200 with that text, a number is that status. */
  function textStub(answers: [RegExp, string | number][]) {
    const asked: { url: string; body?: string }[] = [];
    const fetcher: TextFetcher = async (url, init) => {
      asked.push({ url, body: init?.body });
      const hit = answers.find(([pattern]) => pattern.test(url));
      if (!hit) throw new Error(`the test has no answer for ${url}`);
      return typeof hit[1] === "number" ? { ok: false, status: hit[1], text: async () => "" } : { ok: true, status: 200, text: async () => hit[1] as string };
    };
    return { fetcher, asked };
  }

  it("tells SMILES from a name", () => {
    for (const smiles of ["CCO", "c1ccccc1", "CC(=O)Oc1ccccc1C(=O)O", "C[N+](C)(C)C", "F/C=C/F", "[Na+].[Cl-]", "O"]) expect(looksLikeSmiles(smiles), smiles).toBe(true);
    for (const name of ["ethanol", "ibuprofen", "2-propanol", "soon", "acetic acid", "1-ethylnaphthalene", "2,2'-bithiophene", "", "123"]) expect(looksLikeSmiles(name), name).toBe(false);
  });

  it("reads the compound number off an SDF file", () => {
    expect(cidOfSdf(SDF)).toBe(2244);
    expect(cidOfSdf("no number here\nM  END\n")).toBeNull();
  });

  it("asks a name as a name, in one request, and keeps the name as it was typed", async () => {
    const { fetcher, asked } = textStub([[/name\/aspirin\/SDF\?record_type=3d/, SDF]]);
    expect(await fetchStructure(" aspirin ", fetcher)).toEqual({ sdf: SDF, cid: 2244, title: "aspirin", readAs: "name" });
    expect(asked).toHaveLength(1);
    expect(asked[0].body).toBeUndefined();
  });

  it("sends a SMILES string in the body, where its slashes and hashes do no harm", async () => {
    const { fetcher, asked } = textStub([[/smiles\/SDF\?record_type=3d/, SDF], [/Title/, TITLE]]);
    const found = await fetchStructure("CC(=O)Oc1ccccc1C(=O)O", fetcher);
    expect([found.readAs, found.title, found.cid]).toEqual(["SMILES", "Aspirin", 2244]);
    expect(asked[0].url).not.toContain("CC(");
    expect(asked[0].body).toBe(`smiles=${encodeURIComponent("CC(=O)Oc1ccccc1C(=O)O")}`);
  });

  it("tries a name when what looks like SMILES is none PubChem knows", async () => {
    const { fetcher } = textStub([[/smiles\//, 404], [/name\/CBN\/SDF/, SDF]]);
    const found = await fetchStructure("CBN", fetcher);
    expect([found.readAs, found.title]).toEqual(["name", "CBN"]);
  });

  it("calls a compound by its number when PubChem gives no name for a SMILES string", async () => {
    const { fetcher } = textStub([[/smiles\/SDF/, SDF], [/Title/, 500]]);
    expect((await fetchStructure("CCO", fetcher)).title).toBe("CID 2244");
  });

  it("says which of the three things went wrong", async () => {
    await expect(fetchStructure("   ", textStub([]).fetcher)).rejects.toThrow(/type a name or a SMILES/);
    await expect(fetchStructure("notamolecule", textStub([[/name\//, 404]]).fetcher)).rejects.toThrow(/knows no compound called "notamolecule"/);
    // the compound is there, its 3D structure is not
    await expect(fetchStructure("insulin", textStub([[/SDF\?record_type=3d/, 404], [/cids\/TXT/, "70678557\n"]]).fetcher)).rejects.toThrow(/holds no 3D structure/);
    await expect(fetchStructure("aspirin", textStub([[/SDF/, 503]]).fetcher)).rejects.toThrow(/PubChem answered 503/);
    await expect(fetchStructure("aspirin", textStub([[/SDF/, "<html>busy</html>"]]).fetcher)).rejects.toThrow(/not with a structure file/);
    await expect(fetchStructure("C".repeat(401), textStub([]).fetcher)).rejects.toThrow(/too long/);
  });
});
