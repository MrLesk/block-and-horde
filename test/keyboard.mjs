import assert from "node:assert/strict";

export async function checkKeyboard(a) {
  const command = () => a.evaluate(() => lab.controls.read(lab.game.w.players[0]));
  // Hold into the top wall and omit W's release. A new direction wins,
  // even when an old repeat arrives or WASD and arrows are mixed.
  await a.keyboard.down("KeyW");
  await a.waitForFunction(() => lab.game.w.players[0].y === 318);
  await a.keyboard.down("KeyS");
  await a.keyboard.down("KeyW");
  await a.waitForFunction(() => lab.game.w.players[0].y > 321);
  assert.equal((await command()).dy, 1);
  await a.keyboard.up("KeyS");
  assert.equal((await command()).dy, 0);
  await a.keyboard.up("KeyW");
  await a.keyboard.down("ArrowLeft");
  await a.keyboard.down("KeyW");
  await a.keyboard.down("KeyD");
  await a.keyboard.down("ArrowDown");
  const diagonal = await command();
  assert.deepEqual([diagonal.dx, diagonal.dy], [1, 1]);
  await a.keyboard.up("KeyD");
  await a.keyboard.up("ArrowDown");
  const stopped = await command();
  assert.deepEqual([stopped.dx, stopped.dy], [0, 0]);
  await a.keyboard.up("ArrowLeft");
  await a.keyboard.up("KeyW");
  await a.keyboard.down("KeyW");
  await a.keyboard.press("Meta");
  assert.equal((await command()).dy, 0);
  await a.keyboard.up("KeyW");
  // Once W establishes a repeat stream, silence can release it even
  // without a reversal. Never time out silent keyboards or diagonals.
  const repeats = async () => {
    for (let i = 0; i < 4; i++) {
      await a.waitForTimeout(38);
      await a.keyboard.down("KeyW");
    }
    assert.equal((await command()).dy, -1);
  };
  await a.keyboard.down("KeyW");
  await a.waitForTimeout(750);
  assert.equal((await command()).dy, -1);
  await repeats();
  await a.waitForFunction(() => lab.controls.read(lab.game.w.players[0]).dy === 0);
  await a.keyboard.up("KeyW");
  await a.keyboard.down("KeyW");
  await repeats();
  await a.keyboard.down("KeyD");
  await a.waitForTimeout(750);
  const held = await command();
  assert.deepEqual([held.dx, held.dy], [1, -1]);
  await a.keyboard.up("KeyD");
  await a.keyboard.up("KeyW");
  await a.keyboard.down("ArrowLeft");
  await a.evaluate(() => {
    // Drop the blur event but let the browser report loss of focus.
    Object.defineProperty(document, "hasFocus", { value: () => false, configurable: true });
  });
  assert.equal((await command()).dx, 0);
  await a.evaluate(() => delete document.hasFocus);
  await a.keyboard.up("ArrowLeft");
  await a.evaluate(() => lab.launch());
}
