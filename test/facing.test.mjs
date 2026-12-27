import test from "node:test";
import assert from "node:assert/strict";
import { presets } from "../src/survivors.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Headings, bearing, chargeBearing, chargePose } from "../src/facing.ts";
import {
  directions,
  frameId,
  colossusPreview,
  idleFrame,
  rightStep,
  strike,
  brace,
  rushLeft,
  rushRight,
} from "../src/sprite-layout.ts";
import { COLOSSUS } from "../src/infected.ts";
import { charge } from "../src/charge.ts";
import { COLS, idx } from "../src/grid.ts";
import { idle } from "../src/game.ts";

test("aim follows each of the 16 sectors including the wrap across east", () => {
  for (let direction = 0; direction < directions; direction++) {
    for (const fraction of [-0.49, 0, 0.49]) {
      const angle = ((direction + fraction) * Math.PI * 2) / directions;
      assert.equal(bearing(Math.cos(angle), Math.sin(angle)), direction);
    }
  }
  assert.equal(bearing(-1, 0), 8);
  assert.equal(bearing(0, -1), 12);
  assert.equal(bearing(0, 0), 0);
});

test("players face their aim, foot travel or last real shot without changing the snapshot", () => {
  const h = new Headings();
  const p = Object.freeze({ id: 3, x: 100, y: 100, face: -1 });
  const angle = (player, cmd, shot) => {
    h.begin();
    const { x, y } = h.player(player, cmd, shot);
    return bearing(x, y);
  };
  assert.equal(angle(p), 8);
  assert.equal(angle(p, { ...idle(), dx: 1, dy: 1 }), 2);
  assert.equal(angle(p, idle()), 2);
  const aim = { ...idle(), ax: 0, ay: -51, dx: 1 };
  assert.equal(angle(p, aim), 12);
  assert.equal(angle(p, aim, { x: -1, y: 1 }), 6);
  assert.equal(angle(p), 6);
  assert.equal(angle({ ...p, x: 102, y: 98 }), 14);
  assert.equal(angle({ ...p, x: 138, y: 98 }), 14, "a correction should not turn a player");
  assert.equal(angle({ ...p, x: 140, y: 98, knockback: { by: 1 } }), 14);
  assert.equal(angle({ ...p, x: 140, y: 98, face: 1 }), 0);
  assert.equal(angle({ ...p, id: 8 }), 8, "headings belong to individuals");
  h.reset();
  assert.equal(angle(p), 8);
  angle(p, aim);
  for (let i = 0; i < 241; i++) h.begin();
  assert.equal(angle(p), 8, "a departed player's heading expires");
});

test("the Colossus turns before bracing and stays aligned with each locked lane through impact", () => {
  const at = idx(38, 30);
  for (const [d, step] of [1, COLS + 1, COLS, COLS - 1, -1, -COLS - 1, -COLS, 1 - COLS].entries()) {
    const z = { x: 38, y: 30, from: at - 2, delay: charge.windup, moved: 20 };
    const lane = { phase: "windup", target: at + step * (d % 2 ? 8 : 12) };
    assert.equal(chargeBearing(z, lane, false), 0);
    assert.equal(chargeBearing(z, lane, true), d * 2);
    assert.equal(chargePose(z, lane, false), idleFrame);
    if (d === 6) {
      z.delay = charge.windup - 5;
      assert.equal(chargeBearing(z, lane, false), 14, "turn northeast across zero");
    }
    z.delay = 1;
    assert.equal(chargeBearing(z, lane, false), d * 2);
    assert.equal(chargePose(z, lane, false), brace);
    z.from = at - step * 2;
    for (const phase of ["rush", "breach"]) {
      lane.phase = phase;
      assert.equal(chargeBearing(z, lane, false), d * 2);
      lane.target = at;
      assert.equal(chargeBearing(z, lane, false), d * 2);
      const ticks = d % 2 ? 4 : charge.stride;
      z.moved = ticks * 2;
      assert.equal(chargePose(z, lane, false), rushLeft);
      z.moved += ticks;
      assert.equal(chargePose(z, lane, false), rushRight);
      assert.equal(chargePose(z, lane, true), rushLeft);
    }
  }
});

test("every frame fits the checked-in WebP and its flash uses the same foot anchor", () => {
  const { coords, width, height, sha256 } = JSON.parse(readFileSync("assets/actors.json"));
  const img = readFileSync("assets/actors.webp");
  assert.equal(createHash("sha256").update(img).digest("hex"), sha256);
  assert.equal(img.toString("ascii", 8, 12), "WEBP");
  const occupied = new Uint8Array(width * height);
  const seen = new Set();
  for (let kind = -presets.length; kind <= COLOSSUS; kind++) {
    const last = kind < 0 ? rightStep : kind === COLOSSUS ? rushRight : strike;
    for (let pose = 0; pose <= last; pose++)
      for (let a = 0; a < directions; a += pose >= brace ? 2 : 1) {
        const normal = frameId(kind, pose, a, false);
        for (const hit of [false, true]) {
          const id = frameId(kind, pose, a, hit);
          assert(!seen.has(id));
          seen.add(id);
          const [x, y, w, h, dx, dy] = coords[id];
          assert(w > 0 && h > 0 && x > 0 && y > 0 && x + w < width && y + h < height);
          assert(dx <= 0 && dy < 0 && dx + w > 0 && dy + h >= -3);
          assert.deepEqual(coords[id].slice(2), coords[normal].slice(2));
          if (kind === COLOSSUS) {
            // Only the arena shows the extended fists in the diagonal rush.
            const { height, foot } = colossusPreview;
            const width = pose >= brace ? 59 : colossusPreview.width;
            const left = (width >> 1) + dx;
            assert(left >= 0 && left + w <= width, "clipped fist");
            assert(foot + dy >= 0 && foot + dy + h <= height, "clipped shoulder or foot");
          }
          for (let i = y; i < y + h; i++)
            for (let j = x; j < x + w; j++) {
              assert.equal(occupied[i * width + j], 0);
              occupied[i * width + j] = 1;
            }
        }
      }
  }
  assert.equal(seen.size, 1936);
  assert.equal(seen.size, coords.length);
});
