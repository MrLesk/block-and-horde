import { PAD } from "./camera.ts";
export { PAD };
import { S, W, H, CX, CY } from "./grid.ts";
import { props, removable, type Prop, type PropDamage } from "./props.ts";

export function surface(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}
const dark = "#191c2a";
// Prepaint the weathered highway. Changing scenery never uses the match seed.
// Let the browser paint the menu and handle input between batches. Advancing
// the same iterator at game start finishes any work still outstanding.
function* paint() {
  yield;
  const c = surface(W + PAD * 2, H + PAD * 2);
  let seed = 63871;
  function roll(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  const pick = (colors: string[]) => colors[roll(colors.length)];
  function rect(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(Math.floor(x), Math.floor(y), w, h);
  }
  function oval(x: number, y: number, rx: number, ry: number, color: string) {
    for (let i = -ry; i <= ry; i += 2) {
      const size = Math.round(Math.sqrt(1 - (i * i) / (ry * ry)) * rx);
      rect(x - size, y + i, size * 2, 2, color);
    }
  }
  c.translate(PAD, PAD);
  rect(-PAD, -PAD, c.canvas.width, c.canvas.height, "#425c47");
  const area = W * H;
  for (let i = 0; i < area / 230; i++) {
    if (i % 512 === 0) yield;
    const x = roll(W + 120) - 60,
      y = roll(H + 120) - 60;
    const col = pick(["#4d6549", "#425947", "#556d48", "#375549", "#526744"]);
    for (let j = 0; j < 4; j++) oval(x + roll(30), y + roll(13), roll(15) + 5, roll(9) + 3, col);
  }
  function grass(x: number, y: number) {
    const color = pick(["#8b9b52", "#71894e", "#9b9b49", "#657849", "#94a95f"]);
    rect(x - 3, y + 1, 7, 2, "#304036");
    rect(x - 1, y - 2, 2, 4, color);
    rect(x + 1, y, 2, 2, "#849547");
    rect(x + 3, y - 2, 1, 3, color);
    rect(x - 3, y - 1, 2, 2, "#617c41");
  }
  for (let i = 0; i < area / 180; i++) {
    if (i % 4096 === 0) yield;
    const x = roll(W),
      y = roll(H);
    if (roll(7) === 1) grass(x, y);
    else rect(x, y, roll(4) + 1, roll(2) + 1, pick(["#304c42", "#657847", "#899057", "#637b50"]));
  }
  // Two highways through camp and a narrower service road on each side.
  const X = CX * S,
    Y = CY * S,
    sideX = 50 * S,
    sideY = 34 * S;
  const onRoad = (x: number, y: number) => {
    const dx = Math.abs(x - X),
      dy = Math.abs(y - Y);
    return dx < 57 || dy < 97 || Math.abs(dx - sideX) < 36 || Math.abs(dy - sideY) < 36;
  };
  // Paved lots meet the sidewalks at the outer intersections. The lines
  // are painted on the ground. Only the parked vehicles and cargo are solid.
  function lot(x: number, y: number, type: "parking" | "trucks" | "freight") {
    const w = 26 * S,
      h = 19 * S;
    rect(x - 2, y - 2, w + 4, h + 5, "#303e40");
    rect(x, y, w, h, type === "parking" ? "#50545c" : "#635d57");
    for (let i = 0; i < 90; i++)
      oval(x + 13 + roll(w - 26), y + 6 + roll(h - 12), 4 + roll(10), 2 + roll(4), "#323c472e");
    const paint = "#a19a82";
    if (type === "trucks") {
      for (let i = 0; i <= 4; i++) {
        const u = x + (1 + 6 * i) * S;
        rect(u, y + S, 2, 8 * S, paint);
        rect(u, y + 12 * S, 2, 6 * S, paint);
      }
    } else if (type === "parking") {
      for (const u of [x + S, x + w - 8 * S]) {
        for (let i = 0; i <= 3; i++) rect(u, y + (2 + 5 * i) * S, 7 * S, 2, paint);
      }
    } else {
      // Striped keep-clear zones between the two rows of freight.
      for (const u of [x + 5 * S, x + 17 * S]) {
        const v = y + 8 * S;
        rect(u, v, 4 * S, 3 * S, "#42434a");
        for (let i = 0; i < 4 * S; i += 2)
          for (let j = 0; j < 3 * S; j += 2) if ((i + j) % 12 < 5) rect(u + i, v + j, 2, 2, "#bb8947");
      }
    }
    for (let i = 0; i < 520; i++)
      rect(x + roll(w - 4), y + roll(h - 2), 1 + roll(4), 2, pick(["#363c49", "#55555c", "#747167"]));
  }
  lot(X - 80 * S, Y - 57 * S, "freight");
  lot(X + 54 * S, Y - 57 * S, "parking");
  lot(X - 80 * S, Y + 38 * S, "trucks");
  lot(X + 54 * S, Y + 38 * S, "freight");
  function lane(x: number, y: number, len: number, half: number) {
    rect(x, y - half - 13, len, half * 2 + 30, "#26393b");
    for (let d = -1; d <= 1; d += 2) {
      for (let i = 0; i < len; i += 24) {
        const edge = y + d * (half + 6) - 6;
        rect(x + i, edge, 23, 12, pick(["#66666a", "#716f71", "#60616b"]));
        rect(x + i, edge, 23, 2, "#818182");
        rect(x + i + 2, edge + 3 + roll(6), roll(7) + 2, 2, "#51535b");
        rect(x + i, edge + 10, 23, 2, "#434951");
        if (roll(3) === 0) grass(x + i + roll(22), y + d * (half + 11));
      }
    }
    rect(x, y - half, len, half * 2, "#424653");
    for (let i = 0; i < (len * half) / 140; i++) {
      const rx = x + roll(len - 10),
        ry = y + roll(half * 2 - 12) - half + 6;
      oval(rx, ry, roll(16) + 2, roll(6) + 1, pick(["#3f4451", "#474955", "#40434e", "#464853"]));
    }
    for (const dir of [-1, 1]) {
      const shoulder = y + dir * (half - 5);
      rect(x, shoulder, len, 2, "#918d7b");
      for (let i = 0; i < len; i += 60) {
        if (half > 36) rect(x + i, y + dir * (half >> 1), 24, 2, "#9b9686");
        rect(x + i, shoulder, roll(20), 2, "#65646a");
      }
    }
    for (let i = 0; i < len; i += 48) {
      rect(x + i, y - 4, 38, 2, "#ae8043");
      rect(x + i, y + 1, 38, 2, "#b78746");
    }
    for (let i = 0; i < (len * half) / 18; i++) {
      const u = x + roll(len),
        v = y - half + roll(half * 2);
      rect(u, v, roll(5) + 1, roll(2) + 1, pick(["#363c49", "#464b55", "#525461", "#333946"]));
    }
  }
  const streets = [X - sideX, X, X + sideX];
  for (const x of streets) {
    yield;
    c.save();
    c.translate(x, 0);
    c.rotate(Math.PI / 2);
    lane(0, 0, H, x === X ? 57 : 36);
    c.restore();
  }
  for (const y of [Y - sideY, Y, Y + sideY]) {
    yield;
    const half = y === Y ? 97 : 36;
    lane(0, y, W, half);
    for (const x of streets) {
      if (x === X && y === Y) continue;
      const gap = x === X ? 57 : 36;
      for (const d of [-1, 1]) {
        // Leave the connecting lanes open across both curbs.
        const v = d < 0 ? y - half - 17 : y + half - 7;
        rect(x - gap, v, gap * 2, 24, "#424653");
        rect(x + (d < 0 ? -gap + 4 : 4), v + 10, gap - 8, 3, "#ada689");
        for (let i = 0; i < 6; i++) rect(x + d * (gap + 9) - 3, y - 30 + i * 11, 8, 5, "#85817b");
      }
    }
  }
  // Worn crossings on the west and east ends of the camp.
  for (const a of [-1, 1]) {
    for (let i = -4; i <= 4; i++) {
      const x = X + a * 124 - 10,
        y = Y + i * 19 - 3;
      rect(x, y, 24, 7, "#76777a");
      rect(x, y, 24, 2, "#82807b");
      for (let j = 0; j < 10; j++) rect(x + roll(22), y + roll(7), roll(5) + 1, 1, "#4c505b");
    }
    for (let k = 0; k < 8; k++) rect(X - 55 + k * 15, Y + a * 105, 11, 7, "#6c6862");
    rect(X - 65, Y + a * 103, 130, 6, "#424653");
  }
  for (let i = 0; i < area / 4600; i++) {
    if (i % 512 === 0) yield;
    let x = roll(W),
      y = roll(H);
    if (!onRoad(x, y)) continue;
    const dir = roll(2) ? -1 : 1;
    const length = 4 + roll(13);
    for (let j = 0; j < length; j++) {
      rect(x, y + 1, 3, 1, "#53525a");
      rect(x, y, 3, 1, "#313540");
      if (j === 4) {
        rect(x - 1, y, 1, 5, "#2e3441");
        rect(x - 3, y + 5, 3, 1, "#30333c");
      }
      x += dir * (roll(2) + 1);
      y += roll(4) - 1;
    }
  }
  for (const [x, y] of [
    [-8, 5],
    [8, -6],
    [-20, 1],
    [22, -3],
    [-3, 14],
    [3, -19],
  ]) {
    const u = X + x * S,
      v = Y + y * S;
    oval(u, v, 9, 7, "#303341");
    oval(u, v, 7, 6, "#595760");
    oval(u, v, 6, 5, "#373845");
    for (let j = -3; j < 4; j += 3) rect(u - 4, v + j, 9, 1, "#53515c");
  }
  // Worn fragments, leaf clusters and old stains.
  for (let i = 0; i < area / 1060; i++) {
    if (i % 512 === 0) yield;
    const x = roll(W),
      y = roll(H),
      road = onRoad(x, y);
    for (let n = 0; n < 3; n++)
      rect(
        x + roll(13),
        y + roll(6),
        roll(4) + 1,
        2,
        pick(
          road ? ["#30303d", "#746345", "#846442", "#343343"] : ["#96874a", "#aa8840", "#687443", "#726540"],
        ),
      );
    if (road && roll(15) === 0) {
      oval(x, y, 5, 3, "#493140");
      for (let j = 0; j < 16; j++)
        rect(x + roll(23) - 13, y + roll(11) - 5, 1 + roll(4), 1 + roll(3), "#542e3c");
    }
  }
  function tree(x: number, y: number, size: number) {
    oval(x + 6, y + 3, size + 3, Math.floor(size / 2), "#233b35");
    rect(x - 3, y - 12, 7, 15, "#2c252b");
    for (let j = 0; j < 3; j++) {
      const r = size - j * 4,
        base = y - 5 - j * 9;
      for (let k = 0; k <= r; k += 2) {
        const s = r - k;
        rect(x - s - 2, base - k * 1.5, 2 * s + 4, 5, "#162a2e");
        rect(x - s, base - k * 1.5, 2 * s, 3, "#224138");
        rect(x - s + 2, base - k * 1.5, s, 3, j === 2 ? "#43704e" : "#2e5944");
        rect(x - s + 1, base - k * 1.5, 3, 3, "#548057");
      }
    }
  }
  for (let i = 0; i < area / 760; i++) {
    if (i % 512 === 0) yield;
    const x = roll(W + 160) - 80,
      y = roll(H + 180) - 90;
    if (x >= 0 && y >= 0 && x < W && y < H) continue;
    tree(x, y, 14 + roll(10));
  }
  const carColors = [
    ["#762e2f", "#ad4531", "#dd7043", "#ef9861"],
    ["#263e52", "#34637b", "#5492a0", "#86b2a1"],
    ["#5a5143", "#987644", "#cc9d4e", "#e6c374"],
  ];
  function wreck(w: number, h: number, truck: boolean, paint: string) {
    // Keep the original wheelbase and bumpers. The roof has collapsed
    // inward, exposing the seat frames and a split, blackened engine.
    const ash = "#41404a", steel = "#69616a", coal = "#24212e", rust = "#884635";
    rect(2, 7, w - 4, h - 14, ash);
    rect(5, 5, w - 10, h - 12, "#544b50");
    rect(6, 5, w - 12, 2, steel);
    rect(5, h - 10, w - 12, 3, coal);
    rect(2, 9, 3, 10, steel);
    rect(w - 5, 12, 4, 14, coal);
    rect(w - 4, 15, 2, 7, steel);
    rect(5, h - 13, 9, 3, paint);
    rect(w - 14, 6, 8, 2, paint);
    const cab = truck ? w - 37 : 15;
    if (truck) {
      rect(6, 7, cab - 8, h - 16, dark);
      for (let x = 9; x < cab - 5; x += 5) rect(x, 9, 2, h - 22, ash);
      rect(10, 13, 11, 6, coal);
      rect(17, 18, 12, 4, rust);
    }
    rect(cab - 3, 7, w - cab - 15, h - 16, dark);
    rect(cab - 1, 8, w - cab - 20, h - 20, coal);
    rect(cab + 1, 8, 4, h - 17, ash);
    rect(cab + 2, 10, 2, 5, steel);
    rect(w - 24, 10, 3, 12, "#494049");
    rect(w - 28, 14, 4, 6, "#100f1f");
    rect(w - 30, h - 13, 6, 2, rust);
    rect(w - 17, 9, 10, h - 22, coal);
    for (let i = 0; i < 3; i++) rect(w - 15, 11 + i * 4, 6, 2, ash);
    for (let i = 0; i < 24; i++)
      rect(5 + roll(w - 13), 5 + roll(h - 12), 2 + roll(4), 2, pick([dark, coal, ash, "#653f3c"]));
    for (const [x, y] of [[cab, 19], [w - 17, 12], [w - 12, 21]]) {
      rect(x - 1, y - 1, 5, 3, "#7f342a");
      rect(x, y, 3, 1, "#e65c2b");
      rect(x + 1, y, 1, 1, "#ffbf5b");
    }
  }
  function debris(p: Prop) {
    // Flat fragments leave an unmistakable open path.
    if (p.type === "barrels") {
      oval(12, 12, 12, 10, "#221c2aad");
      oval(11, 12, 8, 7, "#201d28b3");
    }
    for (let j = 0; j < 9; j++) {
      const x = 2 + roll(16), y = 2 + roll(19), w = roll(4) + 1;
      rect(x + 1, y + 1, w, 2, "#21182780");
      rect(x, y, w, 1 + roll(2), p.type === "crates"
        ? pick(["#965b3c", "#c18350", "#543437"])
        : pick(["#8b452f", "#3b3440", "#25222d"]));
    }
  }
  function drawProp(p: Prop, damage = 0) {
    c.save();
    c.translate(p.x * S, p.y * S);
    let w = p.w * S,
      h = p.h * S;
    seed = p.id * 1237 + 7;
    if (damage && damage === p.hp && removable(p)) {
      debris(p);
      c.restore();
      return;
    }
    const box = p.type === "crates";
    rect(2, 3, box ? w - 2 : w + 4, h + 1, "#1618278a");
    rect(4, h + 3, box ? w - 4 : w, 4, "#19172760");
    const [deep, mid, light, trim] = carColors[p.color];
    if (p.type === "crates") {
      rect(0, 0, w, h, dark);
      rect(2, 1, 20, 20, "#885236");
      rect(3, 2, 18, 14, "#daa060");
      rect(5, 4, 14, 10, "#724133");
      for (let j = 0; j < 6; j++) {
        rect(4 + j * 2, 3 + j * 2, 5, 2, "#be7a4d");
        rect(15 - j * 2, 3 + j * 2, 5, 2, "#d49150");
      }
      rect(2, 16, 20, 2, "#4b3031");
      rect(4, 19, 16, 1, "#ad6a3d");
      if (damage) {
        for (const [x, y, length] of [[12, 1, 3], [10, 4, 3], [12, 7, 4], [9, 10, 3], [7, 13, 4], [9, 17, 4]]) {
          rect(x - 1, y, 2, length, "#ffd17c");
          rect(x, y, 3, length, "#3a2327");
        }
        rect(13, 9, 5, 2, "#3a2327");
        rect(17, 7, 4, 2, "#3a2327");
      }
    } else if (p.type === "barrels") {
      for (const [x, y] of [[10, 4], [17, 11], [6, 14]]) {
        oval(x, y + 5, 7, 4, dark);
        rect(x - 7, y, 14, 7, dark);
        rect(x - 5, y, 10, 8, "#922838");
        rect(x - 4, y, 6, 8, "#d8402d");
        rect(x - 5, y + 4, 10, 2, "#ffb53b");
        rect(x - 4, y + 4, 3, 2, "#ffe18a");
        oval(x, y - 1, 7, 4, dark);
        oval(x, y - 1, 5, 3, "#ff7842");
        rect(x - 3, y - 3, 5, 1, "#ffba62");
        rect(x + 1, y - 2, 2, 2, "#702738");
      }
    } else if (p.type === "container") {
      rect(0, -3, w, h + 4, dark);
      rect(2, 0, w - 4, h - 1, deep);
      rect(2, -1, w - 4, h - 11, mid);
      rect(3, -1, w - 6, 2, trim);
      rect(2, h - 12, w - 4, 2, dark);
      for (let i = 6; i < w - 4; i += 7) {
        rect(i, 2, 2, h - 17, deep);
        rect(i - 1, 2, 1, h - 17, light);
        rect(i, h - 10, 2, 7, dark);
        rect(i - 1, h - 10, 1, 7, mid);
      }
      rect(6, h - 9, 11, 5, "#d1af76");
      rect(7, h - 8, 7, 1, deep);
    } else {
      if (p.type === "truck") {
        c.translate(w, 0);
        c.rotate(Math.PI / 2);
        [w, h] = [h, w];
      }
      for (const a of [9, w - 18])
        for (const b of [0, h - 8]) {
          rect(a, b, 11, 8, "#121423");
          rect(a + 1, b + 1, 8, 2, "#33313b");
        }
      rect(0, 6, w, h - 12, dark);
      rect(3, 3, w - 6, h - 6, dark);
      if (damage === p.hp) {
        wreck(w, h, p.type === "truck", mid);
        c.restore();
        return;
      }
      rect(2, 7, w - 4, h - 14, deep);
      rect(5, 5, w - 10, h - 13, mid);
      rect(5, 5, w - 10, 2, light);
      rect(w - 17, 7, 13, h - 17, light);
      rect(w - 14, 9, 10, 2, trim);
      rect(2, 8, 3, 6, "#ff5531");
      rect(2, h - 14, 3, 5, "#ff5531");
      rect(w - 4, 8, 3, 6, "#ffdf84");
      rect(w - 4, h - 15, 3, 6, "#ffdf84");
      rect(w - 3, 15, 3, 7, "#222431");
      rect(0, 14, 3, 8, "#929399");
      rect(w - 24, 6, 8, h - 13, dark);
      rect(w - 22, 8, 5, h - 18, "#2e4754");
      rect(w - 21, 8, 4, 5, "#618292");
      rect(w - 19, 13, 1, 3, trim);
      rect(w - 18, 12, 2, 1, trim);
      rect(w - 20, 14, 1, 3, trim);
      if (p.type === "truck") {
        rect(6, 7, w - 42, h - 16, dark);
        rect(8, 9, w - 46, h - 20, "#313037");
        for (let j = 0; j < 3; j++) rect(10, 11 + j * 5, w - 50, 2, "#232531");
      } else {
        rect(9, 7, 9, h - 16, dark);
        rect(10, 9, 6, h - 21, "#2c4653");
        rect(10, 10, 5, 3, "#5e8392");
      }
      const roof = w - (p.type === "truck" ? 37 : 43);
      rect(roof, 5, w - 23 - roof, h - 12, deep);
      rect(roof + 1, 6, w - 25 - roof, h - 17, light);
      rect(roof + 1, 6, w - 25 - roof, 2, trim);
      rect(roof + 1, h - 11, w - 25 - roof, 3, mid);
      rect(w - 29, 3, 4, 3, dark);
      rect(w - 29, h - 5, 4, 3, dark);
      for (let i = 0; i < 17; i++)
        rect(
          roll(w - 14) + 7,
          roll(h - 18) + 8,
          roll(4) + 1,
          roll(3) + 1,
          pick([deep, "#68382d", "#774330"]),
        );
      if (damage) {
        rect(w - 29, 11, 6, 6, deep);
        rect(w - 27, 12, 6, 3, dark);
        rect(w - 23, 14, 4, 2, "#a7b3b0");
        rect(w - 21, 16, 2, 3, dark);
        if (damage >= 2) {
          oval(w - 12, 17, 7, 7, "#312731");
          rect(w - 15, 15, 5, 5, "#a33624");
          rect(w - 13, 11, 3, 8, "#ff6d2c");
          rect(w - 12, 15, 2, 4, "#ffda6f");
          rect(w - 17, 13, 2, 4, "#ff9b31");
          rect(w - 10, 6, 3, 3, "#38303a");
          rect(w - 13, 2, 5, 3, "#3b3340");
        }
      }
    }
    c.restore();
  }

  for (const p of props) {
    if (!p.hp) drawProp(p);
    for (let j = 0; j < 8; j++) grass(p.x * S + roll(p.w * S + 12) - 6, (p.y + p.h) * S + roll(6) - 3);
  }
  yield;
  // Save just the ground beneath the destructible objects in one small
  // sheet. A hit repaints only its own patch, including the shadow.
  const cells = props.filter((p) => p.hp);
  const sheet = surface(84 * 10, 86 * Math.ceil(cells.length / 10));
  const patches = cells.map((p, i) => {
    const pad = p.type === "crates" ? 0 : 6;
    const x = p.x * S - pad, y = p.y * S - 6, w = p.w * S + 2 * pad, h = p.h * S + 13;
    const u = (i % 10) * 84, v = Math.floor(i / 10) * 86;
    sheet.drawImage(c.canvas, PAD + x, PAD + y, w, h, u, v, w, h);
    return { p, x, y, w, h, u, v };
  });
  for (const p of cells) drawProp(p);
  let current: PropDamage | undefined;
  function update(next?: PropDamage) {
    if (next === current) return false;
    let changed = false;
    for (const { p, x, y, w, h, u, v } of patches) {
      if (next?.[p.id] === current?.[p.id]) continue;
      c.drawImage(sheet.canvas, u, v, w, h, x, y, w, h);
      drawProp(p, next?.[p.id]);
      changed = true;
    }
    current = next;
    return changed;
  }
  return { canvas: c.canvas, update };
}

export function landscape() {
  const drawing = paint();
  let step = drawing.next();
  function warm() {
    if (step.done) return;
    const until = performance.now() + 4;
    do {
      step = drawing.next();
    } while (!step.done && performance.now() < until);
    if (!step.done) schedule();
  }
  function schedule() {
    if (typeof requestIdleCallback === "function") requestIdleCallback(warm, { timeout: 100 });
    else setTimeout(warm, 0);
  }
  schedule();
  return () => {
    while (!step.done) step = drawing.next();
    return step.value;
  };
}
