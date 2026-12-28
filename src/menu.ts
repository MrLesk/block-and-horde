import { fieldGuide } from "./field-guide.ts";
import { leaderboard } from "./leaderboard.ts";
import { landscape } from "./scenery.ts";

export type LinkView = "leaderboard" | "field" | "debug";
export const initial: { view?: LinkView; hash?: string; scenery?: ReturnType<typeof landscape> } = {};

export function fillMenu(
  view: LinkView,
  ground: () => HTMLCanvasElement,
  ranked: boolean,
  pending?: Promise<void>,
) {
  if (view === "field") fieldGuide(document.getElementById("field")!, ground);
  if (view === "leaderboard") void leaderboard(document.getElementById("scores")!, ranked, pending);
}

export function firstMenu(view: LinkView, ranked: boolean) {
  initial.view = view;
  fillMenu(view, () => (initial.scenery ??= landscape())().canvas, ranked);
  initial.hash = location.hash;
}
