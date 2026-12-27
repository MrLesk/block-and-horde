import {
  BARRICADE,
  BLAST_WALL,
  FORTIFIED,
  HZ,
  S,
  SNARE,
  SPIKES,
  TURRET,
  defenseSlots,
  equipment,
  isStructure,
  toolbar,
  type Slot,
  type Structure,
} from "./game.ts";
import { icon } from "./art.ts";

// Only numeric slots enter the simulation. A marker or Salvage is a UI choice,
// never a new weapon ID in saves, multiplayer commands or replays.
export const markers = ["Rally", "Danger", "Defend"] as const;
export type Marker = (typeof markers)[number];
export type Tool = Slot | Marker | "Salvage";
// Categories organise the UI only. Unlocks and supplies never change a slot's
// shortcut or position on the wheel. Every new building needs a category.
const categories = ["Defensive", "Traps", "Offensive"] as const;
export type BuildingCategory = (typeof categories)[number];
const categoryBySlot: Record<Structure, BuildingCategory> = {
  [BARRICADE]: "Defensive",
  [FORTIFIED]: "Defensive",
  [SPIKES]: "Traps",
  [BLAST_WALL]: "Traps",
  [SNARE]: "Traps",
  [TURRET]: "Offensive",
};
export function buildingStat(slot: Structure) {
  const item = equipment[slot];
  switch (item.icon) {
    case "snare":
      return "1 zombie · " + item.hp / HZ + "s";
    case "spikes":
      return item.damage + " damage per hit";
    case "blastwall":
      return item.radius / S + "-tile radius";
    case "turret":
      return HZ / item.interval + " shots/s · " + item.range / S + " tiles";
    default:
      return item.hp + " HP";
  }
}
export const categoryOf = (tool: Tool) =>
  typeof tool === "number" && isStructure(tool) ? categoryBySlot[tool] : undefined;
export const buildingGroups = categories.map((name) => ({
  name,
  slots: defenseSlots.filter((slot) => categoryBySlot[slot] === name),
}));
export const rows: Record<"Fight" | "Build" | "Map", readonly Tool[]> = {
  Fight: toolbar.filter((slot) => !isStructure(slot)),
  Build: [...defenseSlots, "Salvage"],
  Map: markers,
};
export type Group = keyof typeof rows;
export const groupTitle = (group: Group) => group === "Map" ? "Mark" : group;
export const groups: Group[] = ["Fight", "Build", "Map"];
export const toolName = (tool: Tool) => (typeof tool === "number" ? equipment[tool].name : tool);
export const shortcut = (slot: Slot) => {
  const group = isStructure(slot) ? "Build" : "Fight";
  return (group === "Build" ? "B then " : "Fight ") + (rows[group].indexOf(slot) + 1);
};

// Twelve o'clock is the first slot. Never close a gap for an empty or locked
// item, so topping up ammo or unlocking gear cannot move another target.
export function sector(x: number, y: number, count: number, deadZone: number) {
  if (Math.hypot(x, y) < deadZone) return -1;
  return (Math.round((Math.atan2(x, -y) * count) / (2 * Math.PI)) + count) % count;
}

const pixel = (path: string) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges"><path d="' +
  path +
  '"/></svg>';
const symbols = {
  Rally: pixel("M2 1h2v14H2zm3 1h5v1h5v7h-5V9H5z"),
  Danger: pixel("M7 1h2v2h1v2h1v2h1v2h1v2h1v2h1v2H1v-2h1v-2h1V9h1V7h1V5h1V3h1zm0 5v4h2V6zm0 5v2h2v-2z"),
  Defend: pixel("M7 1h2v1h3v1h3v6h-1v2h-2v2h-2v1H9v1H7v-1H6v-1H4v-2H2V9H1V3h3V2h3zM7 4v8h2v-1h2V9h1V5h-2V4z"),
  Salvage: pixel("M1 4h3V2h6v1h2v2h2v2H9V6H7v8H4V6H1zm8 6h6v2H9z"),
};
export const toolIcon = (tool: Tool) =>
  typeof tool === "number" ? icon(equipment[tool].icon) : symbols[tool];
const categoryIcons = {
  Defensive: symbols.Defend,
  Traps: pixel("M1 12V6h1V4h1v2h1v6h2V5h1V2h2v3h1v7h2V6h1V4h1v2h1v8H1z"),
  Offensive: icon("target"),
};
export const categoryLabel = (name: BuildingCategory) => categoryIcons[name] + name;
// Chrome on macOS can look up even unselectable words. A real, empty child
// gives the pointer a text-free target while clicks still reach the control.
export const lookupGuard = '<i class="lookup-guard" aria-hidden="true"></i>';
export const groupIcon = { Fight: icon("target"), Build: icon("hammer"), Map: symbols.Rally };
export const nextIcon = pixel(
  "M4 2h3v1h1v1h1v1h1v1h1v1h1v2h-1v1h-1v1h-1v1H8v1H7v1H4v-3h1v-1h1V9h1V7H6V6H5V5H4z",
);
export const pickerIcon = pixel(
  "M6 0h4v3H6zM6 13h4v3H6zM0 6h3v4H0zM13 6h3v4h-3zM2 2h3v3H2zM11 2h3v3h-3zM2 11h3v3H2zM11 11h3v3h-3zM6 6h4v4H6z",
);
