import { colors } from "../../src/zombie-art.ts";
import { leftStep, rightStep, windup, strike } from "../../src/sprite-layout.ts";
import {
  model,
  renderModel,
  signs,
  detail,
  ink,
  light,
  tooth,
  ash,
  slate,
  rust,
  scar,
  gold,
  silver,
  steel,
  rim,
} from "./volume.mjs";

export function infected(kind, pose) {
  const m = model();
  const { part, path, dot, block } = m;
  const [base, shine, dark, shirt, trim] = colors[kind];
  const mark = {
    k: ink,
    s: base,
    H: shine,
    h: dark,
    t: shirt,
    T: trim,
    a: tooth,
    w: light,
    r: rust,
    R: scar,
    e: gold,
    E: "#fff995",
    g: "#f6ff90",
    i: steel,
    I: silver,
    p: "#ff8b82",
    P: "#ff547a",
    d: "#372435",
    F: "#ff601c",
    L: "#ffe18d",
    U: "#a0e3ff",
    X: "#ebfcff",
    j: "#5b2453",
    u: "#9c3aa9",
    v: "#ff91d8",
    b: "#304530",
    B: "#e2ff60",
    G: "#c0ef18",
  };
  const stamp = (x, y, z, rows, side = false) => m.stamp(x, y, z, rows, mark, side);
  const step = pose === leftStep ? 1 : pose === rightStep ? -1 : 0;
  const ready = pose === windup,
    hit = pose === strike;
  const reach = ready ? -1 : hit ? 2 : 0;
  const raised = ready ? 2 : hit ? 1 : 0;
  let eye;
  function legs(spread = 2, size = 4, length = 2) {
    for (const s of signs) {
      const x = s * spread,
        dy = s * step * length,
        lift = Number(dy < 0);
      part(x, 0, size - 2, spread > 2 ? 4 : 3, 4, 3, ash);
      part(x, dy, 1 + lift, spread > 2 ? 4 : 3, 3, size - 1, ash);
      part(x, dy + 1, lift, 3, 5, 2, dark);
      part(x, dy + 2, lift, 3, 3, 1, ink);
      block(x - 1, dy + 2, size - 1, 2, 1, 1, slate);
    }
  }
  function skull(x, y, z, crown = true) {
    eye = { x, y, z };
    part(x, y, z, 9, 7, 7, base, 1);
    part(x, y, z, 7, 7, 2, dark);
    if (crown) {
      part(x, y, z + 6, 7, 5, 1, shine);
      block(x - 3, y - 1, z + 6, 2, 2, 1, dark);
      dot(x + 1, y - 2, z + 6, base);
    }
    stamp(x - 3, y + 3, z + 5, ["sHsssHs", "kkkskkk", "kehhhek", "sshhsss", "hkkwwks", "shrrrhs"]);
    for (const s of signs) {
      stamp(x + 4 * s, y - 2, z + 4, ["hsskk", "hhskE", "hsssh", "shskk", "hshhr"], true);
      part(x + 4 * s, y - 1, z + 2, 1, 2, 2, dark);
    }
    stamp(x - 3, y - 3, z + 5, ["hssHHss", "sHsssss", "ssshhsh", ".hhhhs."]);
    if (ready || hit) {
      part(x, y + 3, z - 1, 6, 2, 3, rust);
      stamp(x - 2, y + 4, z + 1, hit ? ["wkwkw", "rRRrk", "wakww"] : ["kkwkw", "rrRrk", "shahh"]);
    }
  }
  // Make the holes in the face readable between the bright arms, even
  // when the projected head is only eight pixels across.
  function eyes(pixels, a) {
    if (a > 8) return;
    const { x, y, z } = eye;
    const yaw = ((a - 4) * Math.PI) / 8;
    const u = Math.sin(yaw),
      v = Math.cos(yaw);
    const x0 = 16 + v * x - u * y,
      level = 25 - z + Math.round(0.3 * (v * y + u * x + 3));
    const k = Math.min(a, 8 - a),
      mirror = a > 4;
    const sign = mirror ? -1 : 1;
    const front = k >= 3;
    const cx = Math.round(x0 + sign * (front ? (k === 3 ? 1.35 : 0) : k === 0 ? 2 : k === 1 ? 2.45 : 3));
    const retouch = (offset, dy, pattern) =>
      detail(pixels, (mirror ? 32 - cx : cx) + offset, level - 4 + dy, pattern, mark, mirror);
    const glow = hit || ready ? "E" : "e";
    if (kind === 5) {
      // A narrow pupil remains visible between the moving tentacles.
      if (front) retouch(-3, -1, [".dkkkd.", "dkFeeFk", "kLwkeFk", "kFekeFk", "dkFFRkd", ".dkdkd."]);
      else retouch(-2, -1, [".kkk", "kFee", "kLwk", "kFek", "dkFF", ".dkd"]);
    } else if (front) {
      if (kind === 0) {
        retouch(-3, 0, [
          "kkkhkkk",
          "k" + glow + "khkEw",
          "shshskr",
          hit ? "kwwkwkk" : "shkwwkh",
          hit ? "krRRRrk" : "shkdrks",
        ]);
      } else if (kind === 1) {
        retouch(-3, -1, [".FFLFF.", "kkkhkkk", "keEkeEk", "skshshs", "kwkwkwk", "krRrRrk"]);
      } else if (kind === 2) {
        retouch(-4, 0, [".kkshhkk.", "kFeehFeek", "hkshhshkh", "kwkkkkkwk", "kwkwkwkwk", "hshhhshsh"]);
      } else if (kind === 3) {
        retouch(-4, -1, ["TUIIIITTt", "kkkkkkkkk", "keekhkEek", "khsikihsk"]);
      } else if (kind === 4) {
        retouch(-3, -1, ["srdrdrs", "kkkrkkk", "kEEkEEk", "kkhkhkk", "kwkwkwk", "kwrRrwk", "krwwwrk"]);
      } else {
        retouch(-3, 0, ["kkkgkkk", "kEkhkEk", "bsbhbsb", "skkwkks", "bGkrkGk", ".G..kB."]);
      }
    } else {
      if (kind === 3) retouch(-2, -1, ["TIUT", "kkkk", "keEk", "khsk"]);
      else if (kind === 4) retouch(-1, 0, ["kkk", "keE", "khd", "kww", "kRr", "kkw"]);
      else if (kind === 2) retouch(-2, 0, [".kkk", "kFee", "hkkh", "kkwk", "wkwk"]);
      else retouch(-1, 0, ["kkk", "k" + glow + "E", "hhs"]);
    }
  }
  function walker() {
    legs(2, 3, 1);
    part(0, 0, 3, 6, 4, 5, shirt, 1);
    part(0, 0, 6, 7, 5, 2, trim);
    stamp(-2, 2, 6, ["tThTt", "tTtrt", "ttttr"]);
    stamp(-2, -2, 6, ["ttTrt", "tTtrt", "tTttt"]);
    for (const s of signs) {
      const y = 2 - step * s + reach + (s < 0 ? 1 : 0);
      part(3 * s, 0, 5, 2, 4, 2, shirt);
      path(
        [
          [s * 3, 1, 5],
          [s * 4, y + 2, 5 + raised],
          [s * 4, y + 4, 6 + raised],
        ],
        dark,
        2,
        2,
        2,
      );
      part(s * 4, y + 4, 5 + raised, 2, 3, 2, base);
      dot(s * 4, y + 5, 6 + raised, shine);
      if (ready || hit) dot(s * 4, y + 6, 6 + raised, light);
      if (s > 0) {
        block(2, 2, 5, 3, 3, 1, rust);
        dot(3, 3, 6, scar);
      } else {
        block(-5, y + 5, 5 + raised, 3, 1, 1, dark);
        dot(-5, y + 5, 6 + raised, shine);
      }
    }
    const y = 1 + reach;
    skull(0, y, 7);
    // Missing crown, exposed pink lobes and the ragged edge of a torn sleeve.
    part(-2, y, 13, 5, 5, 2, rust, 1);
    part(-3, y, 14, 3, 4, 2, "#e24757", 1);
    part(-1, y + 1, 14, 3, 3, 2, "#fa5966", 1);
    dot(-3, y + 1, 15, "#ffac80");
    dot(-1, y + 1, 15, "#ffae84");
    dot(-2, y - 1, 15, rust);
    dot(-2, y + 2, 14, rust);
    stamp(-4, y - 2, 14, ["rPprr", "rRrPR", "hrhrh", "shhss"], true);
    stamp(-3, y - 3, 13, ["Rrrsssh", "hrRsssH", "shrhssh", "hhshhhh"]);
    part(3, y + 3, 10, 2, 2, 2, rust);
    dot(3, y + 4, 11, light);
    path(
      [
        [0, -3, 7],
        [1, -3, 5],
        [2, -3, 4],
      ],
      "#cd7f77",
    );
    dot(-2, -3, 6, rust);
    dot(-1, -3, 6, scar);
    if (!hit && !ready) stamp(-3, y + 3, 9, ["shhssss", "hskwwws", "hsrrrsh"]);
  }
  function runner() {
    // Long running stride under a sloping spine. A split scarf trails to the rear.
    for (const s of signs) {
      const x = s * 2,
        y = s * (step === 0 ? 2 : step * 3),
        up = Number(y < 0);
      path(
        [
          [x, -2, 5],
          [x, y, 3],
          [x, y - 2, 1 + up],
        ],
        ash,
        2,
        3,
        2,
      );
      part(x, y - 1, up, 3, 4, 2, dark);
      part(x, y, up, 3, 3, 1, ink);
    }
    part(0, -2, 3, 7, 5, 5, shirt, 1);
    part(0, 0, 5, 7, 6, 4, shirt, 1);
    for (const s of signs) {
      const y = 2 - step * s * 2 - (s > 0 ? 1 : 0) + reach;
      part(4 * s, 0, 6, 3, 4, 3, trim, 1);
      path(
        [
          [4 * s, 0, 6],
          [5 * s, y, 3 + raised],
          [4 * s, y + 4, 3 + raised],
        ],
        base,
        2,
        2,
        2,
      );
      path(
        [
          [4 * s, y + 3, 3 + raised],
          [5 * s, y + 5, 3 + raised],
          [5 * s, y + 7, 4 + raised],
        ],
        tooth,
        2,
        2,
        2,
      );
      path(
        [
          [5 * s, y + 4, 5 + raised],
          [5 * s, y + 7, 5 + raised],
          [5 * s, y + 8, 6 + raised],
        ],
        light,
      );
      dot(4 * s, y + 7, 3 + raised, light);
      dot(4 * s, y + 6, 5 + raised, light);
      dot(5 * s, y + 5, 4 + raised, light);
    }
    const y = 3 + reach;
    skull(0, y, 6, false);
    part(0, y - 1, 11, 9, 8, 2, shirt);
    part(0, y - 1, 12, 7, 6, 1, trim);
    // A triple crest reads above the scarf even when charging head-on.
    for (let n = 0; n < 3; n++) {
      const h = 14 - (n % 2),
        k = y - 2 * n;
      part(0, k, h - 2, 4, 4, 3, rust, 1);
      part(0, k, h, 2, 3, 2, trim);
      block(-1, k, h + 1, 2, 1, 1, "#ffcb36");
    }
    for (const s of signs) {
      part(s * 4, y - 2, 10, 2, 5, 3, shirt, 1);
      path(
        [
          [s * 4, y - 1, 12],
          [s * 4, y - 4, 10],
          [s * 4, -5, 9],
        ],
        trim,
        2,
        2,
        1,
      );
    }
    stamp(-3, y + 3, 12, ["ttFLFtt", "rrrttrr"]);
    stamp(-3, y - 5, 10, ["FFLFFrr", "rrttrrr"]);
    part(0, y - 5, 11, 3, 2, 2, trim);
    path(
      [
        [0, y - 5, 11],
        [-2, -5, 10],
        [-3, -7, 11 + step],
        [-3, -9, 10 + step],
      ],
      shirt,
      2,
      2,
      2,
    );
    path(
      [
        [0, y - 5, 11],
        [1, -4, 9],
        [3, -7, 8 - step],
      ],
      trim,
      2,
      2,
      1,
    );
    path(
      [
        [-1, -5, 11],
        [-2, -7, 12 + step],
      ],
      "#ff6327",
    );
    stamp(-3, y + 3, 10, ["kkkskkk", "keesEek", "hssshss", "kwkwkwk", "hrrrwwh"]);
    for (const s of signs) stamp(s * 4, y, 9, ["hksk", "skkw", "hkww"], true);
  }
  function brute() {
    legs(3, 4, 2);
    part(0, 0, 3, 10, 6, 5, shirt, 1);
    part(0, -1, 6, 12, 7, 6, shirt, 2);
    part(0, -1, 9, 13, 7, 3, trim, 1);
    stamp(-4, 3, 9, ["TTtttTtTT", "TtrtrTttT", "ttTrttTTt", "tttrrtttT", "tttrtttTt"]);
    // A single, massive cuff. Each attack brings the knuckles up, then forward.
    const x = -6,
      y = 1 + step + (hit ? 4 : ready ? -2 : 0),
      z = ready ? 5 : hit ? 3 : 0;
    part(x, 0, 8, 7, 7, 6, base, 1);
    part(x, -1, 11, 5, 4, 3, shine, 1);
    stamp(-9, 3, 12, ["HhHss", "shssh", "hsshs", "shhss"]);
    stamp(-9, -2, 12, ["hshH", "hssh", "sshh", "hssh"], true);
    part(x, y, 5 + z, 6, 5, 5, dark, 1);
    part(x, y, 6 + z, 7, 7, 3, steel, 1);
    part(x, y, 8 + z, 7, 7, 1, silver);
    for (const n of [-2, 1]) {
      dot(x + n, y + 3, 7 + z, light);
      dot(x - 3, y + n, 7 + z, light);
      dot(x + n, y - 3, 7 + z, light);
      dot(x - 3, y + n, 8 + z, ink);
    }
    part(x, y + 1, 2 + z, 6, 6, 5, base, 1);
    part(x, y + 2, 5 + z, 5, 4, 2, shine, 1);
    stamp(x - 2, y + 3, 5 + z, ["HHssh", "skshs", "hkhkh"]);
    stamp(x - 3, y - 1, 5 + z, ["Hssh", "hshs", "hskh"], true);
    for (const t of [-2, 0, 2]) dot(x + t, y + 4, 4 + z, slate);
    // Cracked steel and three brass studs mark the punching arm.
    part(x, y + 1, 3 + z, 8, 8, 5, ink, 1);
    part(x, y + 1, 4 + z, 8, 8, 4, steel, 1);
    part(x, y + 2, 3 + z, 7, 7, 3, silver, 1);
    stamp(x - 3, y + 5, 6 + z, ["IIiiIII", "keiekek", "iLiLiLi", "ikkkiki"]);
    stamp(x - 4, y - 1, 6 + z, ["IiiIIi", "eieiek", "LiLiLi", "iiikii"], true);
    part(x, y - 2, 6 + z, 8, 4, 3, "#b76a31", 1);
    part(x, y - 2, 8 + z, 8, 3, 1, gold);
    block(x - 4, y - 3, 7 + z, 1, 5, 1, gold);
    path(
      [
        [x - 1, 2, 14],
        [x + 2, 3, 12],
        [x + 2, 4, 11],
      ],
      "#a52642",
    );
    block(x - 3, 3, 12, 2, 1, 1, shine);
    part(5, 0, 8, 5, 7, 4, base, 1);
    part(5, -1, 11, 3, 4, 2, shine, 1);
    part(5, 1 - step, 5, 4, 5, 5, dark, 1);
    part(5, 2 - step, 4, 4, 5, 4, base, 1);
    part(5, 3 - step, 6, 3, 3, 2, shine, 1);
    skull(1, 2 + reach, 10);
    part(1, 4 + reach, 9, 8, 6, 3, dark, 1);
    stamp(-2, 6 + reach, 12, ["hkkkksk", "kwwkwkw", "hkhkhhk"]);
    part(1, 5 + reach, 15, 7, 1, 1, dark);
    for (const s of signs) {
      part(1 + s * 3, 6 + reach, 9, 2, 2, 4, tooth);
      dot(1 + s * 3, 7 + reach, 13, light);
    }
    part(0, -5, 8, 4, 2, 4, ink);
    stamp(-1, -6, 10, ["Iii", "iei", "Iii"]);
    path(
      [
        [1, 0 + reach, 16],
        [1, 3 + reach, 16],
        [3, 5 + reach, 14],
      ],
      rust,
    );
    stamp(-3, -4, 10, ["ttTTTtt", "tttrtTT", "trrtTtt", "rrttttT"]);
    for (let i = 0; i < 5; i++) {
      part(i * 2 - 4, -5, 6 + i, 2, 1, 2, i % 2 ? steel : silver);
      dot(i * 2 - 4, -5, 6 + i, ink);
    }
  }
  function armored() {
    legs(2, 4);
    part(0, 0, 4, 8, 6, 6, shirt, 1);
    part(0, 0, 5, 9, 7, 3, steel);
    for (const s of signs) {
      part(5 * s, 0, 6, 4, 6, 4, shirt, 1);
      part(5 * s, -1, 8, 4, 5, 2, trim, 1);
      part(5 * s, 1 - step * s, 4, 3, 4, 3, base, 1);
      part(5 * s, 1 - step * s, 4, 3, 3, 1, dark);
    }
    skull(0, 1, 8, false);
    part(0, 0, 13, 11, 9, 4, shirt, 1);
    part(0, 0, 16, 9, 7, 1, trim);
    part(0, 0, 15, 3, 9, 2, steel);
    part(0, 0, 13, 13, 11, 1, ink);
    part(0, 0, 14, 11, 11, 1, trim);
    block(-4, 5, 14, 3, 1, 1, rim);
    for (const s of signs) {
      part(5 * s, -1, 11, 1, 4, 3, steel);
      dot(s * 4, 4, 15, rim);
      dot(s * 2, 4, 15, steel);
      dot(s * 3, -4, 15, silver);
      dot(s * 3, 4, 13, silver);
      dot(s * 3, -1, 16, steel);
    }
    part(0, -4, 6, 5, 2, 4, steel);
    if (ready || hit) {
      part(-6, ready ? -2 : 3, ready ? 8 : 6, 4, 5, 4, shirt, 1);
      part(-6, ready ? -2 : 3, ready ? 11 : 9, 3, 4, 1, trim);
      block(-4, -5, ready ? 15 : 14, 3, 1, 1, gold);
    }
    // Hazard stripe wraps over the crown. A notched, reinforced shield
    // is deliberately darker than the helmet.
    block(-3, -4, 16, 2, 9, 1, gold);
    block(-3, 3, 15, 2, 2, 1, gold);
    dot(-2, 3, 16, light);
    dot(-3, 0, 16, steel);
    dot(3, 1, 16, rim);
    dot(2, 2, 16, rim);
    for (const s of signs) {
      part(5 * s, -2, 12, 3, 4, 4, steel, 1);
      stamp(s * 6, -3, 14, ["iII", "iki", "iei"], true);
      block(5 * s, 0, 8, 3, 2, 1, gold);
    }
    stamp(-2, -5, 9, ["IiIIi", "ikiki", "eeeee", "ikiki"]);
    stamp(-3, 4, 12, ["kkkskkk", "kehhhek", "skshshs"]);
    // The shield is readable even when its carrier turns away.
    const y = 5 - step + reach;
    part(2, y, 1 + raised, 9, 3, 10, ink, 1);
    part(2, y, 2 + raised, 8, 3, 8, silver);
    part(2, y + 1, 4 + raised, 7, 3, 5, steel);
    stamp(-1, y + 3, 9 + raised, [
      "XUUUTTI",
      "IkkkkkI",
      "ikTTIti",
      "ikktiki",
      "itwwtti",
      "itwwwti",
      "itkwtti",
      "ieeteek",
      "ekkeekk",
    ]);
    block(5, y + 1, 7 + raised, 1, 3, 1, ink);
    dot(4, y + 3, 8 + raised, "#c64c41");
    block(-2, y + 2, 3 + raised, 1, 1, 4, silver);
    for (const i of [0, 4]) dot(i, y + 2, 1 + raised, silver);
    for (const s of signs) stamp(s * 4 + 2, y, 8 + raised, ["I", "t", "t", "t", "i", "e"], true);
  }
  function ravager() {
    legs(2, 4, 2);
    part(0, 0, 3, 7, 5, 7, shirt, 1);
    part(0, -1, 7, 9, 5, 5, rust, 2);
    part(0, -3, 5, 2, 2, 8, tooth);
    for (const s of signs) {
      for (let i = 0; i < 3; i++) {
        const z = 5 + i * 2;
        path(
          [
            [s * 3, 0, z + 1],
            [s * 3, 2, z],
            [s, 3, z],
          ],
          i === 2 ? light : tooth,
        );
        path(
          [
            [s * 2, -2, z + 3],
            [s * 4, -4, z + 5],
          ],
          base,
          2,
          2,
          2,
        );
        path(
          [
            [s * 4, -4, z + 5],
            [s * 5, -6, z + 7],
          ],
          tooth,
        );
        dot(s * 5, -6, z + 7, light);
      }
      const y = -step * s + Math.sign(reach),
        z = raised * 2;
      path(
        [
          [s * 3, 0, 10],
          [s * 6, y, 8 + z],
          [s * 7, y + 1, 5 + z],
        ],
        shirt,
        2,
        2,
        2,
      );
      path(
        [
          [s * 7, y, 5 + z],
          [s * 7, y + 4, 4 + z],
          [s * 7, y + 6, 5 + z],
        ],
        tooth,
        2,
        1,
        2,
      );
      path(
        [
          [s * 7, y + 6, 5 + z],
          [s * 7, y + 8, 7 + z],
          [s * 6, y + 9, 9 + z],
        ],
        light,
      );
      dot(s * 7, y + 4, 5 + z, light);
      path(
        [
          [s * 3, -3, 10],
          [s * 6, -5, 14],
          [s * 7, -6, 16],
        ],
        tooth,
      );
      dot(s * 7, -6, 16, light);
      path(
        [
          [s * 2, -3, 11],
          [s * 3, -3, 16],
          [s * 4, -3, 18],
        ],
        light,
      );
    }
    for (let j = 0; j < 3; j++) {
      part(0, -4, 6 + 2 * j, 3, 1, 1, light);
      part(0, -4, 5 + 2 * j, 1, 1, 1, rust);
    }
    skull(0, 3 + reach, 9);
    part(0, 5 + reach, 9, 6, 4, 2, rust);
    stamp(-3, 6 + reach, 14, ["ssshsss", "hkkkkkh", "keEEEek", "khhshhk", "kwawkwk", "hRrrRkh"]);
    path(
      [
        [0, 1 + reach, 15],
        [0, -3, 16],
      ],
      rust,
      2,
      2,
      2,
    );
    stamp(-2, 3, 8, ["waRww", "rrRrr", "wwRaa", "RrrRr", "waRww"]);
    for (const s of signs) {
      // Bone scythes turn outward. The tips are visible even from the back.
      const y = -step * s + Math.sign(reach);
      path(
        [
          [s * 6, y + 1, 6 + raised],
          [s * 8, y + 3, 5 + raised],
          [s * 9, y + 6, 6 + raised],
        ],
        tooth,
        2,
        2,
        2,
      );
      path(
        [
          [s * 8, y + 3, 6 + raised],
          [s * 9, y + 6, 7 + raised],
          [s * 9, y + 7, 9 + raised],
          [s * 8, y + 7, 11 + raised],
        ],
        light,
        2,
        1,
        1,
      );
      dot(s * 9, y + 7, 7 + raised, scar);
      path(
        [
          [s * 3, -1, 12],
          [s * 5, -3, 18],
          [s * 6, -4, 19],
        ],
        tooth,
        2,
        2,
        1,
      );
      path(
        [
          [s * 5, -3, 18],
          [s * 6, -4, 20],
        ],
        light,
      );
      part(s * 4, 2 + reach, 11, 2, 6, 3, rust);
      block(s * 4, 1 + reach, 13, 1, 4, 1, "#ff7848");
    }
    path(
      [
        [0, 4 + reach, 15],
        [0, 2, 16],
        [0, -3, 17],
      ],
      "#ff5729",
      2,
      2,
      2,
    );
    path(
      [
        [0, 3 + reach, 16],
        [0, -1, 17],
      ],
      "#ffad4b",
    );
    stamp(-2, 6 + reach, 11, ["kwwkk", "kwrwk", "krRrk", "kwkwk"]);
    stamp(-2, 4, 8, ["wwRww", "rrFrr", "waRwa", "rrFrr", "wwRww"]);
  }
  function lasher() {
    legs(2, 3, 1);
    part(0, 0, 3, 7, 6, 6, shirt, 1);
    part(0, -1, 6, 9, 6, 5, shirt, 1);
    function limb(points) {
      path(points, shirt, 2, 2, 2);
      for (let i = 1; i < points.length; i++) {
        const [x0, y0, z0] = points[i - 1],
          [x, y, z] = points[i];
        dot(Math.round((x0 + x) / 2), Math.round((y0 + y) / 2), Math.round((z0 + z) / 2), dark);
        dot(x, y, z, trim);
      }
      const [x, y, z] = points.at(-1);
      part(x, y, z, 2, 2, 2, trim);
      dot(x, y, z, shine);
      dot(x, y + 1, z, light);
      for (let i = 1; i < points.length - 1; i++) {
        const [u, v, h] = points[i];
        dot(u, v + 1, h, "#ff71c3");
        dot(u, v - 1, h + 1, "#d32182");
      }
    }
    for (const s of signs) {
      const y = step * s;
      limb([
        [s * 2, -2, 8],
        [s * 6, -3, 11],
        [s * 7, -4, 16],
        [s * 6, -4, 18 + y],
        [s * 4, -4, 18 + y],
        [s * 3, -4, 16 + y],
      ]);
      path(
        [
          [s * 3, -1, 7],
          [s * 6, 0, 6],
          [s * 7, 2, 5],
        ],
        "#53113f",
        2,
        2,
        2,
      );
      // Telegraph with a high curl. The hit effect continues from the forward tip.
      if (ready)
        limb([
          [s * 3, 0, 7],
          [s * 8, 0, 9],
          [s * 10, 1, 16],
          [s * 9, 2, 18],
          [s * 8, 2, 17],
        ]);
      else if (hit)
        limb([
          [s * 3, 0, 7],
          [s * 7, 4, 8],
          [s * 6, 7, 10],
          [s * 5, 10, 9],
          [s * 4, 11, 8],
        ]);
      else
        limb([
          [s * 3, 0, 7],
          [s * 7, 1, 6],
          [s * 9, 2 + y, 8],
          [s * 9, 3 + y, 11],
          [s * 9, 4 + y, 12],
          [s * 10, 4 + y, 11],
        ]);
      limb([
        [s * 2, 0, 6],
        [s * 4, 2, 4],
        [s * 7, 4 + y, 3],
        [s * 9, 5 + y, 4],
      ]);
      limb([
        [s * 3, -2, 7],
        [s * 6, -5, 6],
        [s * 7, -6, 7 + y],
        [s * 7, -7, 9 + y],
      ]);
    }
    skull(0, 1, 7);
    part(0, 3, 8, 7, 3, 4, dark);
    stamp(-3, 5, 13, ["hkkkkkh", "krEeerk", "kEekeek", "krEeerk", "hkkkkkh", "hhaahhh"]);
    part(0, 4, 9, 7, 3, 6, ink, 1);
    stamp(-3, 6, 13, ["dkekkkd", "kFeLeFk", "kEwkeFk", "kFekeFk", "dkRRRkd", "hdkdkdh"]);
    for (let k = 0; k < 3; k++) {
      part(0, -4, 6 + k * 2, 3, 2, 2, "#66174a", 1);
      dot(0, -5, 7 + k * 2, trim);
    }
    part(0, -3, 9, 5, 2, 4, dark, 1);
    stamp(-2, -4, 12, [".shs.", "hsHsh", "hssss"]);
    for (const s of signs) stamp(s * 4, 1, 12, ["hkkk", "keEk", "krer", "hkkh"], true);
  }
  function bloater() {
    legs(3, 3, 1);
    part(0, 0, 3, 11, 9, 9, dark, 2);
    part(0, 0, 6, 12, 8, 7, shirt, 2);
    part(0, 2, 3, 11, 8, 7, base, 2);
    part(0, 3, 6, 9, 7, 4, base, 1);
    for (const s of signs) {
      const y = -s * step + reach;
      part(s * 6, 0, 7, 5, 6, 5, dark, 1);
      part(s * 7, y, 4 + raised, 3, 4, 6, base, 1);
      part(s * 7, y, 3 + raised, 3, 4, 2, dark, 1);
      part(s * 5, -2, 10, 5, 6, 4, base, 1);
      part(s * 5, -2, 12, 4, 4, 3, shine, 1);
      dot(s * 5, -1, 14, "#f6ff90");
      part(s * 3, -4, 7, 5, 4, 5, base, 1);
      part(s * 3, -4, 10, 3, 3, 3, shine, 1);
      part(s * 6, 2, 9, 3, 3, 3, shine, 1);
      dot(s * 6, 3, 10, "#f6ff90");
    }
    // The deep rings keep the gas sacs legible in a dense crowd.
    part(0, -5, 10, 5, 5, 5, dark, 1);
    part(0, -5, 12, 4, 4, 3, base, 1);
    part(0, -5, 13, 3, 3, 3, shine, 1);
    part(-2, -5, 5, 4, 4, 4, base, 1);
    part(-2, -6, 7, 2, 2, 2, shine);
    skull(0, 2 + reach, 10);
    part(0, 5 + reach, 10, 5, 2, 2, dark);
    stamp(-2, 6 + reach, 12, ["hhshh", "kawkk", "hkrkh"]);
    stamp(-4, 7, 8, [".HgHgHss.", "sHgsHgsHs", "hsHsHsshs", ".hhkrkhh.", "..srkrs.."]);
    for (const s of signs) {
      stamp(7 * s, -1, 10, ["gHshs", "shsks", "hhshs", "hshhs", "hsshh"], true);
      stamp(3 * s - 1, -6, 11, ["sHs", "hgH", "hhs", "shs"]);
      dot(s * 4, 5, 9, scar);
      dot(s * 3, 5, 9, rust);
      part(s * 4, -6, 10, 2, 1, 1, dark);
      part(s * 5, -3, 9, 1, 6, 1, rust);
    }
    // Bulging blisters have dark rims and a single acid-yellow reflection.
    function sac(x, y, z) {
      part(x, y, z, 5, 5, 5, "#364133", 1);
      part(x, y, z + 1, 5, 5, 4, "#86a620", 2);
      part(x, y, z + 3, 4, 4, 3, base, 1);
      part(x, y, z + 4, 3, 3, 2, shine, 1);
      block(x - 1, y, z + 5, 2, 1, 1, "#fcff97");
      dot(x, y + 1, z + 4, "#eeff4a");
    }
    for (const s of signs) {
      sac(s * 6, -2, 10 + (s > 0 ? 1 : 0));
      sac(s * 4, -5, 5);
      stamp(s * 8, -3, 14, ["hHH", "hGH", "hhk", "bkb"], true);
      stamp(s * 6 - 1, 1, 13, ["hGH", "hHh", "kbk"]);
    }
    sac(0, -6, 10);
    stamp(-2, -8, 14, [".HgH.", "hHgHs", "hhshh", "khhkk", "shhsh"]);
    stamp(-4, 7, 8, [".hBgBgGh.", "hGkbbbkhs", "hkGGbGBkh", "hkbBkbbkh", ".hbbbbkh.", "..Gs.hB.."]);
    path(
      [
        [-2, 6 + reach, 11],
        [-2, 7 + reach, 9],
        [-1, 8, 8],
      ],
      "#ccfc36",
    );
    dot(-2, 8, 9, light);
    dot(-1, 8, 7, "#eaff35");
  }
  [walker, runner, brute, armored, ravager, lasher, bloater][kind]();
  const draw = renderModel(m);
  return (a) => {
    const pixels = draw(a);
    eyes(pixels, a);
    return pixels;
  };
}
