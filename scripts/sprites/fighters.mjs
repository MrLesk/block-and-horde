import { model, detail, renderModel, signs, ink, light, steel, silver, gold } from "./volume.mjs";
import { leftStep, rightStep } from "../../src/sprite-layout.ts";

// Both survivors wear rolled sleeves, a survival pack and a tied headband.
// The hand stays clear of the separate weapon layer, which tracks precise aim.
export function fighter(kind, pose) {
  const m = model();
  const { part, path, block, dot, stamp } = m;
  const step = pose === leftStep ? 1 : pose === rightStep ? -1 : 0;
  const red = kind === -1;
  const hair = red ? "#402236" : "#24203c",
    tuft = red ? "#803c36" : "#37365a",
    glint = red ? "#aa5134" : "#585376";
  const skin = red ? "#ffb566" : "#ed9758",
    tan = red ? "#b96141" : "#975047";
  const band = red ? "#e83320" : "#09adbd",
    bandLight = red ? "#ff672f" : "#65ffed",
    bandDark = red ? "#9c1931" : "#17637b";
  const jacket = red ? "#15516a" : "#29406c",
    edge = red ? "#36b4b1" : "#589cd1";
  const pants = "#352c47",
    boot = "#4b2b36",
    strap = "#784039",
    pack = red ? "#687047" : "#445673";
  const accent = red ? "#cebb5f" : "#8accdc";
  // Thick boots and separated strides. One leg pushes off while the other lands.
  for (const s of signs) {
    const k = s * step,
      hip = s * 2,
      toe = k * 2,
      up = Number(k < 0);
    part(hip, 0, 3, 3, 3, 2, pants);
    part(hip, k, 2 + up, 3, 3, 2, pants);
    part(hip, toe, up, 3, 4, 2, boot);
    part(hip, toe + 1, up, 3, 4, 1, ink);
    block(hip - 1, toe + 2, 1 + up, 2, 1, 1, "#844437");
    dot(hip - 1, k + 1, 3, "#765065");
  }
  part(0, 0, 4, 7, 5, 2, strap);
  part(0, 2, 4, 2, 1, 1, gold);
  part(0, 0, 5, 7, 5, 5, jacket, 1);
  part(0, 0, 9, 7, 5, 2, edge, 1);
  for (const s of signs) {
    const x = s * 4;
    part(x, 0, 7, 3, 4, 3, jacket, 1);
    part(x, -1, 8, 3, 3, 2, edge, 1);
    part(x, 0, 6, 3, 4, 2, edge);
    part(x, 1, 6, 3, 4, 1, ink);
    part(x, 3, 6, 2, 3, 2, tan);
    part(x, 3, 7, 2, 2, 1, skin);
    part(x - s, 4, 6, 2, 2, 2, skin);
    dot(x - s, 4, 6, tan);
    part(x, 1, 7, 3, 2, 1, red ? "#73dac1" : "#82c9f3");
    part(x, 2, 6, 2, 1, 2, s < 0 ? bandDark : strap);
    part(s * 2, 2, 6, 1, 1, 4, strap);
    dot(s * 2, 2, 8, gold);
    part(s * 3, -2, 7, 1, 1, 3, strap);
  }
  // Bandolier, canvas pouch and a bedroll strapped above the pack.
  stamp(-1, 2, 8, ["..b", ".Yb", "Yb.", "b.."], { b: strap, Y: gold });
  part(0, -3, 5, 7, 4, 5, ink, 1);
  part(0, -4, 5, 5, 3, 4, pack);
  part(0, -5, 7, 5, 1, 1, accent);
  part(0, -4, 9, 7, 3, 2, pack);
  part(0, -4, 10, 7, 2, 1, accent);
  part(0, -5, 6, 1, 1, 2, strap);
  dot(0, -5, 6, gold);
  for (const s of signs) part(2 * s, -4, 9, 1, 3, 2, strap);
  if (!red) {
    part(4, -4, 6, 3, 3, 5, ink);
    stamp(3, -5, 9, ["mmm", "klk", "mmk"], { m: silver, k: ink, l: bandLight });
    part(5, -4, 10, 1, 1, 5, ink);
    dot(5, -4, 14, bandLight);
  }
  // Hairline, brow and jaw are separate planes so they read in profile.
  part(0, 0, 10, 9, 7, 8, hair, 1);
  part(0, 1, 10, 7, 7, 6, tan, 1);
  part(0, 1, 11, 7, 7, 4, skin, 1);
  const palette = {
    s: skin,
    t: tan,
    k: ink,
    h: hair,
    H: tuft,
    g: gold,
    w: light,
    o: "#e8671b",
    d: "#394769",
    b: "#663343",
  };
  stamp(
    -3,
    4,
    13,
    red ? ["tkssskt", "sksssks", "tssstst", "bhtttbh"] : ["kkkkkkk", "kwgkogk", "tkkkkkt", "hdddhhh"],
    palette,
  );
  for (const s of signs) {
    stamp(
      4 * s,
      -1,
      13,
      red ? ["hhhtk", "tshsk", "thtss", "hhhtt"] : ["kkkkk", "tthog", "thtkk", "hhddd"],
      palette,
      true,
    );
    dot(4 * s, 0, 12, skin);
    dot(4 * s, 2, 11, tan);
  }
  part(0, 0, 14, 9, 9, 2, band);
  part(0, 0, 15, 9, 9, 1, bandLight);
  for (const s of signs) {
    block(s * 4, -4, 14, 1, 3, 1, bandDark);
    dot(4 * s, 2, 15, band);
  }
  // Swept hair with uneven spikes and a broken band of rim light.
  part(0, 0, 16, 9, 8, 2, hair, 1);
  part(0, 0, 17, 7, 6, 2, tuft, 1);
  part(-2, -1, 17, 3, 4, 2, hair, 1);
  part(2, -1, 17, 2, 4, 2, hair);
  part(-1, 2, 18, 3, 3, 1, tuft, 1);
  block(-2, 3, 17, 3, 1, 1, hair);
  block(-3, 2, 18, 2, 1, 1, glint);
  dot(-1, 2, 18, glint);
  block(0, -2, 18, 1, 3, 1, hair);
  dot(-3, -1, 18, glint);
  if (red) {
    block(-3, 0, 18, 2, 2, 1, tuft);
    block(3, 1, 17, 2, 2, 1, hair);
    // A pair of kicked-up locks and an orange edge against the night road.
    path(
      [
        [-3, 1, 17],
        [-4, 0, 18],
        [-5, 0, 18],
      ],
      hair,
      2,
      2,
      1,
    );
    part(-1, 0, 17, 3, 3, 3, tuft, 1);
    path(
      [
        [-1, -1, 18],
        [0, 0, 19],
        [1, 1, 19],
      ],
      hair,
    );
    path(
      [
        [-4, 1, 17],
        [-3, 2, 18],
        [-1, 2, 18],
      ],
      "#c45930",
    );
    dot(-3, 2, 18, "#f08948");
    block(2, -2, 18, 3, 2, 1, hair);
    block(1, -2, 18, 2, 2, 1, tuft);
    block(1, 3, 17, 2, 2, 1, hair);
    dot(3, 0, 18, glint);
    stamp(-2, -5, 8, ["gPggP", "skeks", "sskss", "ssssg"], { g: accent, P: strap, s: pack, e: gold, k: ink });
    part(-3, -5, 5, 1, 2, 2, bandDark);
    dot(-3, -5, 6, bandLight);
  } else {
    part(0, -2, 17, 7, 4, 1, hair);
    part(0, -4, 17, 3, 2, 1, tuft);
    part(1, -2, 18, 5, 3, 1, hair);
    part(-2, -1, 18, 3, 3, 1, tuft);
    block(-3, 1, 18, 2, 2, 1, glint);
    part(0, 3, 10, 7, 3, 1, "#156683");
    stamp(-3, 4, 10, ["sLsssss", "dmdmmdm"], { s: band, L: bandLight, d: ink, m: bandDark });
  }
  // Tails whip in opposite phases so the silhouette survives a turn.
  part(-1, -5, 14, 3, 2, 2, bandDark);
  part(-1, -6, 14, 2, 1, 2, bandLight);
  path(
    [
      [-1, -5, 15],
      [-3, -7, 14],
      [-5, -9, 13 + step],
      [-6, -10, 14 + step],
    ],
    band,
    2,
    2,
    2,
  );
  path(
    [
      [-2, -6, 15],
      [-4, -7, 15 + step],
      [-5, -9, 14 + step],
    ],
    bandLight,
  );
  path(
    [
      [-1, -5, 14],
      [-1, -7, 12],
      [0, -9, 11 - step],
      [1, -10, 11 - step],
    ],
    bandDark,
    2,
    1,
    2,
  );
  path(
    [
      [-1, -5, 14],
      [-1, -7, 13],
      [0, -9, 12 - step],
      [1, -10, 12 - step],
    ],
    band,
    2,
    1,
    1,
  );
  dot(-2, -6, 15, red ? "#ff9b4c" : "#d7ffec");
  const draw = renderModel(m);
  const glasses = { ...palette, l: "#83f8ff", m: "#309dbd", q: "#944139", a: "#ffcf7c", v: "#ff8048" };
  // Exact eye placement for the five front views. Mirrors affect only the
  // face, never the headband knot, shoulder straps or radio.
  const faces = red
    ? [
        [16, ["htska", "stska", "tqsss", "hhtth"]],
        [15, ["htskas", "ttskas", "sqtsas", ".htttt"]],
        [14, ["htskassa", "stskasss", "tqtsass.", ".htttth"]],
        [13, ["htkasskat", "tskasskas", "qtsasasss", ".httttth"]],
        [12, ["htkasskat", "tskasskas", "qtsaaasst", ".httttth."]],
      ]
    : [
        [16, ["kkkkk", "htkwl", "ttkmm", "hhkkk"]],
        [15, ["hkkkkkk", "ttkwllk", "thkmmmk", ".hkkkk"]],
        [14, ["hkkkkkkk", "stkwllkk", "ttkmmmk.", ".hkkkkk"]],
        [13, ["hkkkkkkkk", "tkwllkwlk", "hkmmmkmmk", ".hkkkkkkk"]],
        [12, ["kkkkkkkkk", "kwllkkwlk", "kmmmkmmmk", ".kkkkkkk."]],
      ];
  return (a) => {
    const pixels = draw(a);
    if (a <= 8) {
      const f = Math.min(a, 8 - a);
      const [x, rows] = faces[f];
      detail(pixels, x, 13, rows, glasses, a > 4);
    }
    return pixels;
  };
}
