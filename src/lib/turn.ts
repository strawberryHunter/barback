/**
 * Which screen the app shows and from which side a new one comes in, so that changing screens reads as turning
 * slides: a screen later in the top menu comes in from the right, an earlier one from the left.
 */

/** The screens in the order of the top menu; an opened molecule sits just behind the first screen. */
export const SCREENS = ["landing", "work", "back", "guide", "models", "method", "engine"] as const;
export type Screen = (typeof SCREENS)[number];

/** The screen for a choice in the top menu: the first one shows the opened molecule when there is one. */
export function screenOf(view: "molecule" | "back" | "guide" | "models" | "method" | "engine", open: boolean): Screen {
  if (view === "molecule") return open ? "work" : "landing";
  return view;
}

/** The side a screen comes in from when it takes the place of another; null when it is the same screen. */
export function comesFrom(before: Screen, now: Screen): "left" | "right" | null {
  const step = SCREENS.indexOf(now) - SCREENS.indexOf(before);
  return step === 0 ? null : step > 0 ? "right" : "left";
}

type View = "molecule" | "back" | "guide" | "models" | "method" | "engine";
const PAGES: readonly View[] = ["back", "guide", "models", "method", "engine"];

/** What the address asks for: a page, an opened molecule, or the first screen ("" stands for that one). */
export function viewIn(search: string): View | "" {
  const params = new URLSearchParams(search);
  const view = params.get("view") as View | null;
  if (view && PAGES.includes(view)) return view;
  return view === "molecule" || params.has("example") || params.has("q") ? "molecule" : "";
}

/** The query of the address for a screen, so that every page has a link of its own. A link that names its molecule stays as it is. */
export function searchOf(screen: Screen, before = ""): string {
  if (screen === "landing") return "";
  if (screen !== "work") return `?view=${screen}`;
  const params = new URLSearchParams(before);
  return !params.has("view") && (params.has("example") || params.has("q")) ? before : "?view=molecule";
}

const TITLES: Record<Screen, string> = {
  landing: "Barback: atomistic structures to Martini 3 models, and back",
  work: "Martini 3 model",
  back: "Beads to atoms",
  guide: "Bead types",
  models: "Validation results",
  method: "How it was tested",
  engine: "How it works",
};

/** The title of the browser tab for a screen; an opened molecule gives its name. */
export function titleOf(screen: Screen, molecule?: string): string {
  if (screen === "landing") return TITLES.landing;
  return `${screen === "work" && molecule ? molecule : TITLES[screen]} | Barback`;
}
