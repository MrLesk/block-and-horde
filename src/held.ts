import { equipment, FLAMETHROWER, PISTOL, type Slot } from "./game.ts";
import { surface } from "./scenery.ts";

// The grip sits at (0,0). Paint at native scale once, then rotate the finished
// pixels with the actual shot angle. The body alone snaps to 16 directions.
const ink = "#141424";
const palette: Record<string, string> = {
  "#": ink,
  i: "#39435e",
  s: "#8196af",
  S: "#b9d1de",
  w: "#fff1cf",
  b: "#894238",
  B: "#f59343",
  f: "#fb5837",
  y: "#ffbe45",
  g: "#4e6d44",
  G: "#9dbb56",
  L: "#d9ea82",
  v: "#7551a7",
  V: "#c798ff",
};

function prepare(item: (typeof equipment)[number]) {
  const c = surface(32, 18);
  function pixels(x: number, y: number, rows: string[], accent = "") {
    for (const [j, row] of rows.entries())
      for (let i = 0; i < row.length; i++) {
        const color = row[i];
        if (color === ".") continue;
        c.fillStyle = color === "a" ? accent : palette[color];
        c.fillRect(8 + x + i, 9 + y + j, 1, 1);
      }
  }
  let end = 0;
  switch (item.icon) {
    case "pistol":
      pixels(2, -3, [
        ".##########",
        ".#wSSSSSSs#",
        ".#Ssssssyy#",
        ".#iii#iiyy#",
        ".#bB#s#####",
        "#bB###.....",
        "###........",
      ]);
      end = 13;
      break;
    case "uzi":
      pixels(0, -5, [
        ".###..####.###...",
        ".#s####ss###s#...",
        "#wSSSSSSSSSSs#...",
        "#isss####isss####",
        "#issi#yy#isis#SS#",
        "#iisiiiiiisis#si#",
        ".####si##i#######",
        "....#ii#..#......",
        "....#si####......",
        "....#ii#.........",
        "....####.........",
        "....#Ss#.........",
        "....#si#.........",
        "....####.........",
      ]);
      end = 17;
      break;
    case "shotgun":
      pixels(0, -3, [
        ".....###############",
        "....#wSSSSSSSSSSSsi#",
        "..###sssssssssssssi#",
        ".#BBbiiii#yyyy#iiii#",
        "#Bb######BBffb######",
        "###......#####......",
      ]);
      end = 20;
      break;
    case "minigun":
      pixels(1, -5, [
        "....#####.###....###.",
        "...#SSSSs##y######y##",
        "..#Sssssi#y#SSSSS#ySS#",
        "..#sisisi#B#iiiii#Bii#",
        ".##ssissi#y#SSSSS#ySS#",
        ".#iissisi#B#iiiii#Bii#",
        ".#i#######y#SSSSS#ySS#",
        ".##yyBBb##B#######B##",
        "..#BBbb#..##.....##..",
        "...####..............",
      ]);
      end = 23;
      break;
    case "launcher":
      pixels(-6, -8, [
        ".............######..........",
        "............#ySSSsf#....##...",
        ".............#i##i######s#...",
        "###.....###########ssssss###.",
        "#yB######SSSSSSSSS#wSSSSS#S##",
        "#yBBBBBBsii#yyyBB##sisisi#si#",
        "#Bb###iiss#ywwwyyy#iiiiii#si#",
        "#b##..#ii#yBbyyBBf#SSssss#ii#",
        "##....##i#BBbyyBBf#i#i#######",
        ".....#si##yfbyyBBb##s#.......",
        "....#si#.#BBbbBBbb##i#.......",
        "....#ii#..#bbfffb#.###.......",
        "....###....######............",
      ]);
      end = 23;
      break;
    case "sniper":
      pixels(-5, -8, [
        "........###.....####.........",
        ".......#SS#######Vy#.........",
        ".......#iisSSSssiVw#.........",
        "........###i##i##Vy#.....####",
        ".#######..##########.....#Si#",
        "#VVVVvv####wSSSSSS#######sSi#",
        "#VvvvVVVVVssssiiVVvssssssiii#",
        "#vvv####iiiiiivvvv###########",
        "#vv#..#v####sS####...........",
        "###..#v#...#ii#..............",
        ".....##....###...............",
      ]);
      end = 24;
      break;
    case "flamethrower":
      pixels(-3, -6, [
        "..########.............",
        ".#fBfBffb#..####.......",
        "#fByBffbb####wS#.....##",
        "#fByBfbb#Sssss#######y#",
        "#fByfbbb#siiiisssssi#B#",
        ".#ByBBb##iiBBiiiiiii#y#",
        "..#####.##ii###########",
        "....#######b#..........",
        "....#Bb#.#b#...........",
        "....###..##............",
      ]);
      end = 20;
      break;
    case "bazooka":
      pixels(-6, -5, [
        "###..........####.....###",
        "#LL##########sgg######By#",
        "#GG#LLLLLyLLLLLLLLLL#Bff#",
        "#Gg#GGGGGfGGGGGGGGGG#Bff#",
        "#gg#gggggfgggggggggg#Bff#",
        "#gi#iiiiifiiiiiiiiii#Bff#",
        "#######ii#####ii######BB#",
        "......#i#....#i#.....###.",
        "......##.....##..........",
      ]);
      end = 19;
      break;
    case "grenade":
      pixels(2, -5, [
        "...#####..",
        "...#wSs##.",
        "..##ii#.#.",
        ".#LLGG##..",
        "#GGGGGgg#.",
        "#yyyyyyy#.",
        "#Ggggggg#.",
        ".#ggggi#..",
        "..#####...",
      ]);
      break;
    default: {
      const colors = {
        barricade: "#ffd27a", fortified: "#a3c2d6", spikes: "#8afcd7", blastwall: "#ff573b", turret: "#60edff", snare: "#ffcb60",
      };
      pixels(
        2,
        -5,
        [
          ".......#####",
          ".......#wwa#",
          ".......#aaa#",
          ".#######aaa#",
          "#BBBBBBsaaa#",
          "#bbbbbbiaaa#",
          ".#######aaa#",
          ".......#aaa#",
          ".......#iii#",
          ".......#####",
        ],
        colors[item.icon],
      );
    }
  }
  return { image: c.canvas, end };
}
const held = equipment.map(prepare);
const muzzle = surface(9, 9);
muzzle.fillStyle = "#ff8737";
muzzle.fillRect(0, 3, 7, 3);
muzzle.fillRect(1, 1, 3, 7);
muzzle.fillStyle = "#fff6ad";
muzzle.fillRect(0, 4, 8, 1);
muzzle.fillRect(1, 3, 3, 3);

// Move the grip to the visible side of the pack as the player aims north.
const hand = [0, 0, -1, -2, -3, -2, -1, 0, 0, -1, -2, -4, -6, 4, 2, 1];
const shoulder = [0, 0, -1, -2, -3, -2, -1, 0, 0, 0, -1, -2, -3, 2, 1, 0];
const grip = (slot: Slot, angle: number) => (held[slot].end >= 17 ? shoulder : hand)[angle];

export function barrel(slot: Slot, angle: number, ux: number, uy: number, distance: number) {
  const reach = Math.min(distance, held[slot].end - 1);
  return { x: ux * reach + grip(slot, angle), y: uy * reach - (uy > 0 ? 1 : 0) };
}
export const tracerMs = 82;

// Keep the tracer short, even when a round crosses the whole arena.
export function drawUziTracer(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  tx: number,
  ty: number,
  age: number,
) {
  if (age >= tracerMs) return;
  const dx = tx - x,
    dy = ty - y;
  const progress = Math.max(0, Math.min(1, age / 64));
  const length = 32 / Math.max(32, Math.hypot(dx, dy));
  const tail = (1 - length) * progress;
  const head = tail + length;
  c.beginPath();
  c.moveTo(x + dx * tail, y + dy * tail);
  c.lineTo(x + dx * head, y + dy * head);
  c.lineWidth = 2;
  c.strokeStyle = "#ffad40";
  c.stroke();
  c.lineWidth = 1;
  c.strokeStyle = "#fff6bd";
  c.stroke();
}
export function drawHeld(
  c: CanvasRenderingContext2D,
  slot: Slot | undefined,
  x: number,
  y: number,
  dx: number,
  dy: number,
  angle: number,
  remaining: number,
) {
  const item = slot ?? PISTOL;
  const { image, end } = held[item];
  const flash = end && item !== FLAMETHROWER;
  const recoil = flash && remaining > 78 ? (remaining > 105 ? 2 : 1) : 0;
  c.save();
  c.translate(x + grip(item, angle), y - (dy > 0 ? 9 : 8));
  if (dx < 0) c.scale(-1, 1);
  c.rotate(Math.atan2(dy, Math.abs(dx)));
  c.drawImage(image, -8 - recoil, -9);
  if (flash && remaining > 105) c.drawImage(muzzle.canvas, end - recoil - 1, -4);
  c.restore();
}
