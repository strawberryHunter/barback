/**
 * Looks a measured octanol-water log P up at PubChem (US National Library of Medicine).
 *
 * This is the one place in Barback that leaves the machine, and it is never called on its own: the page asks
 * only when a user presses the button, and says what it sends. What goes out is the molecule as a molfile,
 * nothing else; PubChem's terms allow at most five requests a second, and a lookup makes three.
 *
 * The same holds for the structure of a molecule that is asked for by name or by SMILES (fetchStructure, below):
 * only what was typed goes out, and only when it is sent off.
 *
 * The parsing is kept apart from the network so that it can be tested on saved answers.
 */

const REST = "https://pubchem.ncbi.nlm.nih.gov/rest";

/** One measured value, as PubChem holds it. */
export interface MeasuredLogP {
  value: number;
  /** the paper or database PubChem credits it to, empty when it credits none */
  reference: string;
}

export interface LookupResult {
  cid: number;
  /** PubChem's name for that compound */
  title: string;
  values: MeasuredLogP[];
  url: string;
}

/** The compound ids of an answer to a structure search. */
export function cidsOfSearch(json: unknown): number[] {
  const list = (json as { IdentifierList?: { CID?: unknown } })?.IdentifierList?.CID;
  if (!Array.isArray(list)) return [];
  return list.filter((c): c is number => typeof c === "number");
}

/** The compounds of a property answer whose formula is the one asked for, smallest id first. */
export function sameFormula(json: unknown, formula: string): { cid: number; title: string }[] {
  const rows = (json as { PropertyTable?: { Properties?: unknown } })?.PropertyTable?.Properties;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r): r is { CID: number; MolecularFormula?: string; Title?: string } => typeof (r as { CID?: unknown }).CID === "number")
    .filter((r) => r.MolecularFormula === formula)
    .map((r) => ({ cid: r.CID, title: r.Title ?? `CID ${r.CID}` }))
    .sort((a, b) => a.cid - b.cid);
}

/** Pulls a number out of what PubChem writes, which is sometimes "log Kow= 3.97" and sometimes 3.97. */
function numberOf(value: unknown): number | null {
  const v = value as { Number?: unknown[]; StringWithMarkup?: { String?: string }[] };
  if (Array.isArray(v?.Number) && typeof v.Number[0] === "number") return v.Number[0];
  const text = v?.StringWithMarkup?.[0]?.String;
  if (typeof text !== "string") return null;
  const found = /-?\d+(\.\d+)?/.exec(text.replace(/^[^=:]*[=:]/, ""));
  return found ? Number(found[0]) : null;
}

/**
 * The measured log P values of a PubChem record. One line per value: the same measurement is often listed
 * several times, once per database that copied it, and the fullest citation among them is the one kept.
 */
export function measuredLogP(json: unknown): MeasuredLogP[] {
  const found = new Map<string, MeasuredLogP>();
  const walk = (section: { TOCHeading?: string; Section?: unknown[]; Information?: unknown[] }, path: string[]) => {
    const here = [...path, section.TOCHeading ?? ""];
    if (section.TOCHeading === "LogP" && here.includes("Experimental Properties")) {
      for (const raw of section.Information ?? []) {
        const info = raw as { Value?: unknown; Reference?: unknown[] };
        const value = numberOf(info.Value);
        if (value === null) continue;
        const reference = typeof info.Reference?.[0] === "string" ? (info.Reference[0] as string) : "";
        const key = value.toFixed(2);
        const before = found.get(key);
        if (!before) found.set(key, { value, reference });
        else if (reference.length > before.reference.length) found.set(key, { value, reference });
      }
    }
    for (const child of section.Section ?? []) walk(child as typeof section, here);
  };
  const record = (json as { Record?: { Section?: unknown[] } })?.Record;
  for (const child of record?.Section ?? []) walk(child as Parameters<typeof walk>[0], []);
  return [...found.values()];
}

/** What a lookup needs of fetch, so that a test can hand it saved answers. */
export type Fetcher = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * The measured log P of the molecule in `molfile`, or null when PubChem holds none.
 * Throws when PubChem cannot be reached or answers with an error, so the page can say which it was.
 */
export async function lookupLogP(molfile: string, formula: string, fetcher: Fetcher): Promise<LookupResult | null> {
  const ask = async (url: string, body?: string) => {
    const answer = await fetcher(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    if (!answer.ok) {
      if (answer.status === 404) return null; // PubChem says "not found" with a 404, which is an answer, not a failure
      throw new Error(`PubChem answered ${answer.status}`);
    }
    return answer.json();
  };

  // 1. which compounds have this structure, stereochemistry aside, since the measured value usually sits on the racemate
  const search = await ask(`${REST}/pug/compound/fastidentity/sdf/cids/JSON?identity_type=same_connectivity`, `sdf=${encodeURIComponent(molfile)}`);
  const cids = search ? cidsOfSearch(search) : [];
  if (!cids.length) return null;

  // 2. of those, the ones that are the molecule itself and not a salt or a mixture
  const props = await ask(`${REST}/pug/compound/cid/${cids.slice(0, 20).join(",")}/property/MolecularFormula,Title/JSON`);
  const candidates = props ? sameFormula(props, formula) : [];
  if (!candidates.length) return null;

  // 3. the first of them that has a measured value
  for (const { cid, title } of candidates.slice(0, 3)) {
    const view = await ask(`${REST}/pug_view/data/compound/${cid}/JSON?heading=LogP`);
    const values = view ? measuredLogP(view) : [];
    if (values.length) return { cid, title, values, url: `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}#section=LogP` };
  }
  return null;
}

/** Like Fetcher, for answers that are text. */
export type TextFetcher = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

const SMILES_TOKENS = /^(?:\[[^\]\s]+\]|Br|Cl|[BCNOPSFI]|[bcnops]|[-=#$:/\\.+()%@]|\d)+$/;

/**
 * Whether what was typed is a SMILES string and not a name: only the letters and signs of SMILES, and either a
 * capital atom letter or a ring number. "CCO" and "c1ccccc1" are; "ethanol", "soon" and "2-propanol" are not.
 */
export function looksLikeSmiles(query: string): boolean {
  const q = query.trim();
  return SMILES_TOKENS.test(q) && /[A-Z]|\d/.test(q) && /[A-Za-z]/.test(q);
}

export interface FetchedStructure {
  /** the molecule with all its atoms in three dimensions, as an SDF file */
  sdf: string;
  cid: number | null;
  /** the name as it was typed; for a SMILES string PubChem's name of the compound, or its number when it gave none */
  title: string;
  readAs: "name" | "SMILES";
}

/** The compound id an SDF file of PubChem carries, or null. */
export function cidOfSdf(sdf: string): number | null {
  const found = /> <PUBCHEM_COMPOUND_CID>\s*\n\s*(\d+)/.exec(sdf);
  return found ? Number(found[1]) : null;
}

/**
 * The 3D structure PubChem holds for a name or a SMILES string. What looks like SMILES is asked as SMILES first and
 * then as a name. Throws with the reason when PubChem knows no such compound, knows it without a 3D structure, or
 * cannot be reached.
 */
export async function fetchStructure(query: string, fetcher: TextFetcher): Promise<FetchedStructure> {
  const q = query.trim();
  if (!q) throw new Error("type a name or a SMILES string first");
  if (q.length > 400) throw new Error("that is too long for a name or a SMILES string: drop the structure as a file instead");
  const form = { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } };
  const ask = (way: "name" | "SMILES", what: string) =>
    way === "name" ? fetcher(`${REST}/pug/compound/name/${encodeURIComponent(q)}/${what}`) : fetcher(`${REST}/pug/compound/smiles/${what}`, { ...form, body: `smiles=${encodeURIComponent(q)}` });
  const ways: ("name" | "SMILES")[] = looksLikeSmiles(q) ? ["SMILES", "name"] : ["name"];
  let flat: "name" | "SMILES" | null = null;
  for (const way of ways) {
    const answer = await ask(way, "SDF?record_type=3d");
    if (answer.ok) {
      const sdf = await answer.text();
      if (!sdf.includes("M  END")) throw new Error("PubChem answered, but not with a structure file");
      const cid = cidOfSdf(sdf);
      // a name stays as it was typed; a SMILES string gets the name PubChem has for the compound
      let title = way === "name" || cid === null ? q : `CID ${cid}`;
      if (way === "SMILES" && cid !== null) {
        // the name is only for show: without it the molecule is called by its number, and the reason goes to the console
        try {
          const named = await fetcher(`${REST}/pug/compound/cid/${cid}/property/Title/JSON`);
          if (named.ok) title = titleOf(JSON.parse(await named.text())) ?? title;
          else console.warn(`PubChem gave no name for compound ${cid}: it answered ${named.status}`);
        } catch (error) {
          console.warn(`PubChem gave no name for compound ${cid}:`, error);
        }
      }
      return { sdf, cid, title, readAs: way };
    }
    if (answer.status !== 404) throw new Error(`PubChem answered ${answer.status}`);
    // not found in 3D: is the compound there at all?
    const known = await ask(way, "cids/TXT");
    if (known.ok) flat = flat ?? way;
    else if (known.status !== 404) throw new Error(`PubChem answered ${known.status}`);
  }
  if (flat) throw new Error(`PubChem knows this ${flat === "name" ? "compound" : "SMILES"} but holds no 3D structure of it, which happens with large, very flexible or charged molecules. Draw it in another program and drop the file here`);
  throw new Error(`PubChem knows no compound called "${q}". Check the spelling, or drop a structure file`);
}

/** The Title of the first compound of a property table, or null. */
function titleOf(json: unknown): string | null {
  const rows = (json as { PropertyTable?: { Properties?: { Title?: unknown }[] } })?.PropertyTable?.Properties;
  const title = Array.isArray(rows) ? rows[0]?.Title : undefined;
  return typeof title === "string" && title ? title : null;
}
