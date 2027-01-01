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
