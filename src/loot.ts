import { CRATE_TICKS, HZ, type Crate, type Player } from "./game.ts";
import { surface } from "./scenery.ts";

const ink = "#191426",
  gold = "#ffcf3d";
const chest = surface(20, 16);
const palette: Record<string, string> = {
  "#": ink,
  G: gold,
  W: "#fff7bb",
  O: "#f88b22",
  B: "#b4481c",
  d: "#612937",
};
[
  "  ################  ",
  " #WWWWWWWWWWWWWWWW# ",
  " #WGGGOGGGGGGOGGGG# ",
  "#WGGGO########OGGGO#",
  "#GGGG####WWWW##GGGO#",
  "#OGOO###WWWG###OOGO#",
  "########WWG#########",
  "#OBBO##WWWGGGG#OBBO#",
  "#GGGO####GGGG##OGGG#",
  "#GOBO####GGG###OBGO#",
  "#GOBO###GGG####OBGO#",
  "#GOBO###GG#####OBGO#",
  "#GOBO###G######OBGO#",
  "#GGGGOddddddddOGGGO#",
  " #OBBBBBBBBBBBBBBO# ",
  "  ################  ",
].forEach((row, y) => {
  for (let x = 0; x < row.length; x++) {
    if (row[x] === " ") continue;
    chest.fillStyle = palette[row[x]];
    chest.fillRect(x, y, 1, 1);
  }
});

export function drawCrates(
  c: CanvasRenderingContext2D,
  crates: Crate[],
  time: number,
  reduced: boolean,
  local: Player,
  left: number,
  top: number,
  touch: boolean,
) {
  const width = c.canvas.width,
    height = c.canvas.height;
  const inset = Math.min(height / 4, touch ? 58 : 40);
  let visible = false,
    nearest = Infinity,
    direction = 0;
  for (const { x, y, end } of crates) {
    const dx = x - left,
      dy = y - top;
    if (dx > 10 && dx < width - 10 && dy > inset + 12 && dy < height - inset) visible = true;
    else {
      const d = (x - local.x) ** 2 + (y - local.y) ** 2;
      if (d < nearest) {
        nearest = d;
        direction = Math.atan2(y - local.y, x - local.x);
      }
    }
    if (dx < -16 || dy < -8 || dx > width + 16 || dy > height + 32) continue;
    const leftTicks = end - time;
    const color = leftTicks <= 3 * HZ ? "#ff7039" : gold;
    const bob = reduced ? 0 : Math.round(1.5 * Math.sin(leftTicks * 0.21));
    c.fillStyle = "#19142699";
    c.fillRect(x - 11, y - 4, 22, 6);
    c.drawImage(chest.canvas, x - 10, y - 16 + bob);
    // The bar counts down until the crate disappears.
    c.fillStyle = ink;
    c.fillRect(x - 10, y + 2, 20, 4);
    c.fillStyle = color;
    c.fillRect(x - 9, y + 3, Math.max(1, Math.ceil((18 * leftTicks) / CRATE_TICKS)), 2);
    const marker = y - 26 + bob;
    c.fillStyle = ink;
    for (let k = 0; k < 6; k++) c.fillRect(x - 6 + k, marker + k, 13 - k * 2, 3);
    c.fillStyle = color;
    for (let k = 0; k < 6; k++) c.fillRect(x - 5 + k, marker + k + 1, 11 - k * 2, 1);
    c.fillStyle = "#fffbd4";
    c.fillRect(x - 5, marker + 1, 11, 1);
    if (!reduced) {
      const side = Math.floor(leftTicks / 9) % 2 ? 1 : -1;
      c.fillStyle = "#fffbd4";
      c.fillRect(x + 13 * side - 2, y - 14 - 3 * side, 5, 1);
      c.fillRect(x + 13 * side, y - 16 - 3 * side, 1, 5);
    }
  }
  // On narrow screens the first kill can easily be outside the camera.
  // Point to just one crate and keep the cue clear of the touch controls.
  if (!visible && nearest < Infinity && local.health) {
    const radius = Math.min(72, Math.min(width, height) * 0.24);
    const ux = Math.cos(direction),
      uy = Math.sin(direction);
    c.save();
    c.translate(Math.round(local.x + ux * radius), Math.round(local.y + uy * radius));
    c.rotate(direction);
    c.beginPath();
    c.moveTo(9, 0);
    c.lineTo(-4, -7);
    c.lineTo(-1, 0);
    c.lineTo(-4, 7);
    c.closePath();
    c.lineWidth = 3;
    c.lineJoin = "round";
    c.strokeStyle = ink;
    c.stroke();
    c.fillStyle = gold;
    c.fill();
    c.restore();
    // Use the same bolt as the chest. Keep it upright as the arrow turns.
    c.drawImage(
      chest.canvas,
      6,
      3,
      9,
      10,
      Math.round(local.x + ux * (radius - 9)) - 4,
      Math.round(local.y + uy * (radius - 9)) - 5,
      9,
      10,
    );
  }
}
