import { COLS, ROWS, CX, CY, S, idx } from "./grid.ts";

// The map is shared by every match. A match only records damage to the
// objects that have been hit. The center tile is also the network owner key.
const health = { car: 3, truck: 3, crates: 2, barrels: 1, container: 0 };
export type Prop = {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  type: keyof typeof health;
  color: number;
  hp: number;
  cx: number;
  cy: number;
};
export type PropDamage = Record<number, number>;
export const terrain = new Uint8Array(COLS * ROWS);
export const props: Prop[] = [];
export const propAt: (Prop | undefined)[] = new Array(terrain.length);
export const removable = (p: Prop) => p.type === "crates" || p.type === "barrels";
export function validDamage(id: number, damage: number) {
  const p = propAt[id];
  return p?.id === id && Number.isInteger(damage) && damage > 0 && damage <= p.hp;
}
export function clearProp(ground: Uint8Array, p: Prop) {
  for (let j = p.y; j < p.y + p.h; j++) ground.fill(0, idx(p.x, j), idx(p.x + p.w, j));
}

function prop(dx: number, dy: number, width: number, h: number, type: Prop["type"], color = 0) {
  // A pair of adjacent wooden boxes has two independent 2x2 footprints.
  const w = type === "crates" ? 2 : width;
  for (let offset = 0; offset < width; offset += w) {
    const x = CX + dx + offset,
      y = CY + dy;
    const id = idx(x + (w >> 1), y + (h >> 1));
    const p = { id, x, y, w, h, type, color, hp: health[type], cx: (x + w / 2) * S, cy: (y + h / 2) * S };
    props.push(p);
    for (let j = y; j < y + h; j++) {
      terrain.fill(1, idx(x, j), idx(x + w, j));
      propAt.fill(p, idx(x, j), idx(x + w, j));
    }
  }
}

prop(-17, -8, 5, 3, "car", 0);
prop(11, 5, 5, 3, "car", 1);
// One fuel cache at each parked car, clear of the camp exits and both main roads.
prop(-11, -5, 2, 2, "barrels");
prop(17, 5, 2, 2, "barrels");
prop(14, -10, 6, 3, "container", 0);
prop(11, -9, 2, 2, "barrels");
prop(-15, 8, 4, 2, "crates");
prop(-21, 6, 2, 2, "barrels");
prop(-6, -16, 3, 6, "truck", 1);
prop(6, 12, 3, 6, "truck", 0);
prop(-19, -18, 6, 3, "container", 1);
prop(-11, -17, 2, 2, "crates");
prop(-28, -7, 4, 2, "crates");
prop(-34, 4, 5, 3, "car", 2);
prop(-28, 12, 6, 3, "container", 0);
prop(-27, 16, 2, 2, "barrels");
prop(-15, 18, 5, 3, "car", 1);
prop(-4, 19, 3, 6, "truck", 2);
prop(1, -23, 3, 6, "truck", 2);
prop(14, -21, 4, 2, "crates");
prop(22, 16, 6, 3, "container", 1);
prop(19, 16, 2, 2, "crates");
prop(29, -6, 5, 3, "car", 2);
prop(24, 5, 4, 2, "crates");
prop(30, -16, 2, 2, "barrels");
prop(-33, -17, 5, 3, "car", 2);

// The four lots outside the service roads have different approaches.
// Northwest freight yard, with two rows of containers and a loading aisle.
prop(-78, -54, 6, 3, "container", 1);
prop(-69, -54, 6, 3, "container", 0);
prop(-60, -54, 4, 2, "crates");
prop(-78, -46, 2, 2, "barrels");
prop(-59, -47, 3, 6, "truck", 2);
prop(-76, -42, 6, 3, "container", 2);
prop(-68, -42, 6, 3, "container", 1);
// Northeast parking lot. Gaps in the rows let the horde in from both sides.
prop(56, -54, 5, 3, "car", 2);
prop(56, -48, 5, 3, "car", 0);
prop(56, -42, 2, 2, "barrels");
prop(73, -54, 5, 3, "car", 1);
prop(73, -44, 5, 3, "car", 0);
prop(65, -46, 4, 2, "crates");
// Southwest truck stop.
prop(-78, 40, 3, 6, "truck", 0);
prop(-72, 40, 3, 6, "truck", 1);
prop(-60, 40, 3, 6, "truck", 2);
prop(-78, 52, 4, 2, "crates");
prop(-67, 51, 3, 6, "truck", 1);
prop(-60, 53, 2, 2, "barrels");
// Southeast supply depot.
prop(56, 40, 6, 3, "container", 0);
prop(64, 40, 4, 2, "crates");
prop(75, 40, 3, 6, "truck", 0);
prop(66, 47, 2, 2, "barrels");
prop(56, 49, 3, 6, "truck", 1);
prop(64, 53, 6, 3, "container", 2);
prop(73, 53, 4, 2, "crates");

// The north and south approaches to the main crossing.
prop(-44, -54, 5, 3, "car", 0);
prop(-32, -48, 6, 3, "container", 2);
prop(-32, -42, 4, 2, "crates");
prop(-21, -54, 2, 2, "barrels");
prop(-16, -46, 5, 3, "car", 1);
prop(2, -53, 3, 6, "truck", 1);
prop(-5, -42, 2, 2, "barrels");
prop(12, -54, 6, 3, "container", 0);
prop(20, -54, 4, 2, "crates");
prop(17, -40, 5, 3, "car", 2);
prop(32, -49, 3, 6, "truck", 0);
prop(41, -43, 2, 2, "barrels");
prop(-43, 40, 4, 2, "crates");
prop(-36, 48, 3, 6, "truck", 2);
prop(-25, 42, 6, 3, "container", 1);
prop(-15, 51, 5, 3, "car", 0);
prop(-6, 43, 3, 6, "truck", 0);
prop(3, 53, 2, 2, "barrels");
prop(12, 41, 4, 2, "crates");
prop(19, 51, 5, 3, "car", 2);
prop(30, 43, 6, 3, "container", 0);
prop(33, 48, 2, 2, "barrels");
prop(42, 51, 3, 6, "truck", 1);

// Roadside wrecks and supplies along the highway and its side streets.
prop(-78, -21, 5, 3, "car", 1);
prop(-68, -26, 4, 2, "crates");
prop(-60, -20, 6, 3, "container", 0);
prop(-53, -15, 3, 6, "truck", 1);
prop(-72, -7, 5, 3, "car", 0);
prop(-60, 5, 5, 3, "car", 2);
prop(-78, 12, 2, 2, "barrels");
prop(-70, 18, 6, 3, "container", 1);
prop(-72, 27, 4, 2, "crates");
prop(-58, 24, 5, 3, "car", 1);
prop(-48, 14, 3, 6, "truck", 2);
prop(-40, 21, 4, 2, "crates");
prop(-38, -7, 2, 2, "barrels");
prop(39, -24, 6, 3, "container", 2);
prop(46, -16, 3, 6, "truck", 0);
prop(59, -28, 2, 2, "barrels");
prop(68, -24, 5, 3, "car", 0);
prop(59, -14, 4, 2, "crates");
prop(74, -7, 5, 3, "car", 1);
prop(60, -5, 2, 2, "barrels");
prop(42, 4, 5, 3, "car", 0);
prop(36, 17, 2, 2, "barrels");
prop(44, 25, 6, 3, "container", 1);
prop(56, 12, 5, 3, "car", 2);
prop(63, 23, 6, 3, "container", 0);
prop(72, 6, 4, 2, "crates");
prop(76, 17, 3, 6, "truck", 2);
