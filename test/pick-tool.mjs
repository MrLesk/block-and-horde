import { isStructure } from "../src/game.ts";

// Follow the same two taps as a player. Tapping the active Fight button
// would swap guns, so only change groups if necessary.
export async function pickTool(page, slot) {
  const group = slot === "Salvage" || isStructure(slot) ? "Build" : "Fight";
  if ((await page.getAttribute("#hud", "data-group")) !== group)
    await page.tap('button[data-group="' + group + '"]');
  await page.tap("#picker");
  await page.tap('#tool-wheel .tool[data-tool="' + slot + '"]');
}
