// Run with Node 24 from the project root using node docs/examples/area-crate.mjs
// Each row tries two independent failures, the east owner and the room owner.
// We use the real area simulation, input queues, views and backup records.
// The connections have one step of delay per hop. There is no WebRTC,
// wall-clock scheduling or election in this small experiment.
import assert from "node:assert/strict";
import { COLS, coord, idle, CRATE_TICKS } from "../../src/game.ts";
import { Lab } from "../../test/region-lab.mjs";

// Keep one later checkpoint in the simulation to catch a delayed duplicate.
const replaySteps = [12, 13, 14, 15, 16, 17, 26, 28];
export const crateReplay = () => areaCrate().filter(({ step }) => replaySteps.includes(step));

export function areaCrate() {
  const match = new Lab(32, "split", {
    live: false,
    edit(w) {
      // Keep the wave open and the crossing at column 42 clear.
      Object.assign(w, { tick: 100, wave: 1, intermission: 0, walls: [], lastDrop: 95 });
      w.zombies = [
        { id: w.nextId++, kind: 0, x: 75, y: 15, from: 75 + COLS * 15, moved: 0, delay: 999, hp: 1, hit: 0 },
      ];
      w.spawned = 1;
      w.crates = [{ x: coord(42), y: coord(30), end: 95 + CRATE_TICKS }];
      for (const p of w.players) {
        const racing = p.id === 9 || p.id === 10;
        p.x = coord(racing ? (p.id === 9 ? 41 : 43) : p.id % 2 ? 14 : 69);
        p.y = coord(racing ? 30 : 20 + p.id);
        p.health = 52;
      }
    },
  });
  assert.equal(match.owners.length, 4);
  const [west, east] = match.owners;
  assert.equal(west.id, 3);
  assert.equal(east.id, 4);
  // In the published diagram the east owner also supplies P10’s camera.
  const seats = new Map(match.layout.seats);
  assert.equal(match.layout.workers[seats.get(10)], east.id);
  assert.equal(match.layout.workers[seats.get(9)], west.id);
  assert.equal(west.sector.bounds.right, 42);
  assert.equal(east.sector.bounds.left, 42);
  const records = [];
  const find = (w, id) => w.players.find((p) => p.id === id);
  for (let t = 1; t <= 35; t++) {
    match.play((id) => {
      const move = idle();
      if (t === 12 && id === 9) move.dx = 1;
      if (id === 10 && (t === 12 || (t >= 19 && t <= 27))) move.dx = -1;
      return move;
    });
    if (t < 12) continue;
    // Lose the east owner and everything on that device. Recover a copy
    // using the surviving records. Leave the live run untouched.
    const w = match.recover(new Set([east.id]));
    const withoutHost = match.recover(new Set([1]));
    const mine = find(match.views.get(10).w, 10);
    const westCopy = find(west.sector.w, 10),
      eastCopy = find(east.sector.w, 10);
    assert.ok(!westCopy || !eastCopy);
    const a = find(w, 9),
      b = find(w, 10);
    for (const recovered of [w, withoutHost]) {
      assert.equal(recovered.players.length, 31);
      assert.equal(recovered.players.filter((p) => p.id === 10).length, 1);
      assert.equal(
        find(recovered, 9).health + find(recovered, 10).health + 25 * recovered.crates.length,
        129,
      );
    }
    if (mine.health === 77) assert.equal(b.health, 77);
    if (replaySteps.includes(t) || t === 35) {
      records.push({
        step: t,
        eastHealth: eastCopy?.health,
        latest: east.journal.latest,
        confirmed: east.journal.committed,
        backups: [...match.clients.values()].flatMap((peer) => {
          const copy = peer.copies.get(east.worker);
          return copy ? [copy.index] : [];
        }),
        writer: eastCopy ? "east" : westCopy ? "west" : "in transit",
        displayed: mine.health,
        restored9: a.health,
        restored10: b.health,
        crates: w.crates.length,
        hostLost9: find(withoutHost, 9).health,
        hostLost10: find(withoutHost, 10).health,
        hostLostCrates: withoutHost.crates.length,
      });
    }
  }
  assert.equal(match.clients.get(1).stats.steps, 0);
  return records;
}

if (import.meta.main) console.table(areaCrate());
