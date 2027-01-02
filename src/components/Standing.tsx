/** What related programs do, as a table of yes and no, and the names that the pages of the validation share. */
import account from "../data/provenance.json";
import type { Provenance } from "../lib/provenance";
import { cx, FOCUS, LIST, TABLE } from "./ui";

const ACCOUNT = account as Provenance;

/** A data set's name as a row of a table: without the force field's name in front and without the file in brackets. */
export function shortName(name: string): string {
  const short = name.replace(/^Martini 3 /, "").replace(/\s*\([^)]*\)\s*$/, "");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export const TESTS: { key: "random" | "similar" | "other"; name: string }[] = [
  { key: "random", name: "A random tenth left out" },
  { key: "similar", name: "Similar molecules left out" },
  { key: "other", name: "A library never seen" },
];

/** The tools of the table of features, Barback first. */
export const TOOLS = [
  { name: "Barback", url: null },
  { name: ACCOUNT.against.tool, url: ACCOUNT.against.url },
  { name: "Backward", url: "https://github.com/Tsjerk/Backward" },
  { name: "CG2AT2", url: "https://github.com/owenvickery/cg2at" },
  { name: "cg2all", url: "https://github.com/huhlim/cg2all" },
] as const;

type Has = readonly [boolean, boolean, boolean, boolean, boolean];

/** What each tool does as its public version and its README stand, in the order of TOOLS. A yes says the tool does it, not how well. */
export const FEATURES: readonly { what: string; has: Has }[] = [
  { what: "Atoms to Martini 3: mapping and bead types", has: [true, true, false, false, false] },
  { what: "Beads back to atoms", has: [true, false, true, true, true] },
  { what: "Back to atoms for any molecule, from one structure of it", has: [true, false, false, false, false] },
  { what: "Runs in the browser, nothing to install", has: [true, false, false, false, false] },
  { what: "Command line", has: [true, true, true, true, true] },
  { what: "MCP server for AI assistants", has: [true, false, false, false, false] },
  { what: "GROMACS folder that runs as it is", has: [true, false, false, true, false] },
  { what: "Checks each result: geometry, bonds through rings", has: [true, false, false, true, false] },
  { what: "Relaxes the atoms with a force field", has: [false, false, true, true, false] },
];

/** Which of the other tools do a thing too, in words: what a phone shows in place of the columns. */
export function alsoBy(has: Has): string {
  const others = TOOLS.filter((_, k) => k > 0 && has[k]).map((tool) => tool.name);
  if (!has[0]) return `Not Barback; ${others.join(", ")}`;
  if (!others.length) return "Only Barback";
  return others.length === TOOLS.length - 1 ? "All of them do" : `Also ${others.join(", ")}`;
}

/** What each program does: a table of yes and no, or on a phone a list with the programs named. */
export function Features() {
  return (
    <>
      <ul className={cx(LIST, "divide-y divide-line sm:hidden")}>
        {FEATURES.map((f) => (
          <li key={f.what} className="py-2 text-[16px] leading-snug">
            <span className="block text-ink">{f.what}</span>
            <span className="block text-muted">{alsoBy(f.has)}</span>
          </li>
        ))}
      </ul>
      {/* relative: nothing placed out of the flow may leave this scroller */}
      <div className="relative hidden overflow-x-auto sm:block">
        <table className={cx(TABLE, "min-w-[52rem]")}>
          <thead>
            <tr className="border-b border-ink">
              <th scope="col" className="py-2 pr-4 text-left font-semibold text-ink">
                Function
              </th>
              {TOOLS.map((tool) => (
                <th key={tool.name} scope="col" className="w-[7.75rem] whitespace-nowrap px-2 py-2 text-left font-semibold text-ink">
                  {tool.url ? (
                    <a href={tool.url} target="_blank" rel="noreferrer" className={cx("underline decoration-line underline-offset-2 hover:decoration-accent", FOCUS)}>
                      {tool.name}
                    </a>
                  ) : (
                    tool.name
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((f) => (
              <tr key={f.what}>
                <th scope="row" className="py-1.5 pr-4 text-left font-normal text-ink">
                  {f.what}
                </th>
                {f.has.map((yes, k) => (
                  <td key={k} className={cx("px-2 py-1.5", yes ? "text-ink" : "text-muted")}>
                    {yes ? "yes" : "no"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
