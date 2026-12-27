/**
 * Looks a measured octanol-water log P up at PubChem (US National Library of Medicine).
 *
 * This is the one place in Barback that leaves the machine, and it is never called on its own: the page asks
 * only when a user presses the button, and says what it sends. What goes out is the molecule as a molfile,
 * nothing else; PubChem's terms allow at most five requests a second, and a lookup makes three.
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
