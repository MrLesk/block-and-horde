import { test } from "node:test";
import assert from "node:assert/strict";
import { equipment, FLAMETHROWER, HZ, idle } from "../src/game.ts";
import { FlameJet, drawFlame } from "../src/flame-effects.ts";

const gun = equipment[FLAMETHROWER];

test("one continuous flame covers manual, automatic and rapid fire between damage ticks", () => {
  for (const ticks of [gun.manual, gun.auto, Math.ceil(gun.manual / 2)]) {
    const jet = new FlameJet();
    for (let shot = 0; shot < 8; shot++) {
      const now = 100 + (shot * ticks * 1000) / HZ;
      jet.pulse(now, 1, 0);
      assert.equal(jet.started, 100);
      for (let ms = 0; ms <= (ticks * 1000) / HZ; ms += 1000 / 144) {
        assert.equal(jet.opacity(now + ms), 1);
      }
    }
    // A missing release from a remote player must still stop the jet.
    assert.equal(jet.opacity(2000), 0);
    jet.pulse(2100, 1, 0);
    assert.equal(jet.started, 2100);
  }
});

test("steering tracks the mouse or stick immediately, auto-fire keeps its target and release fades", () => {
  const jet = new FlameJet();
  const cmd = { ...idle(), slot: FLAMETHROWER, fire: 1, ax: 40, ay: -7 };
  jet.pulse(100, 0, 1);
  jet.follow(115, cmd, true);
  assert.deepEqual([jet.x, jet.y], [1, 0]);
  jet.follow(130, { ...cmd, ax: 0, ay: -30 }, false);
  assert.deepEqual([jet.x, jet.y], [0, -1]);
  jet.follow(140, { ...cmd, fire: 2 }, false);
  assert.deepEqual([jet.x, jet.y], [0, -1]);
  jet.follow(150, idle(), false);
  assert.ok(jet.opacity(175) > 0 && jet.opacity(175) < 1);
  assert.equal(jet.opacity(220), 0);
});

test("the full jet stays connected up to terrain, including with reduced motion", () => {
  const jet = new FlameJet();
  jet.pulse(0, 1, 0);
  const tip = { x: 19, y: 0 };
  const draws = (limit, now, reduced) => {
    const strips = [];
    const context = {
      save() {},
      restore() {},
      rotate() {},
      translate() {},
      fillRect(x, y, width, height) {
        strips.push([x, y, width, height]);
      },
    };
    drawFlame(context, { ray: () => limit }, jet, tip, now, reduced);
    return strips;
  };
  assert.deepEqual(draws(15, 100, false), []);
  for (const limit of [44, gun.range]) {
    const strips = draws(limit, 100, true);
    assert.deepEqual(strips, draws(limit, 170, true));
    for (const reduced of [true, false]) {
      const visible = draws(limit, 100, reduced);
      assert.ok(visible.every(([x, , width]) => x + width <= limit - tip.x));
      for (let d = 0; d < limit - tip.x; d++) {
        assert.ok(visible.some(([x, , width]) => x <= d && d < x + width));
      }
    }
  }
});
