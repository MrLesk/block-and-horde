import assert from "node:assert/strict";
import { idle } from "../src/game.ts";

export async function checkCrowns(page) {
  const counts = await page.evaluate((input) => {
    // Use a separate arena so the test doesn't move the live player.
    const arena = new lab.arena.constructor(document.createElement("canvas"));
    const preview = { touch: false, targeting: false, salvage: false };
    const label = (id) => (id === 1 ? "Host" : "P" + id);
    const path = () => "lan";
    let tag;
    const text = arena.text.bind(arena);
    arena.text = (name, x, y, ...args) => {
      if (name === label(1)) tag = { x, y };
      text(name, x, y, ...args);
    };
    function walk(size, role, { local = false, clear = false, hover = false } = {}) {
      const game = new lab.game.constructor(Array.from({ length: size }, (_, i) => i + 1));
      const [player, friend] = game.w.players;
      const viewer = local ? player : friend;
      const roleFor = (id) => (id === player.id ? role : "");
      // In the starting formation P2 is one column over. P3 is directly above P1.
      if (clear || hover) player.x = friend.x + 96;
      const distance = clear ? 90 : hover ? 10 : 24;
      // In a crowd, pass through the pointer to reveal and hide the host's name.
      const command = hover ? { ...input, ax: 96, ay: -8 } : input;
      const frames = new Set();
      for (let dy = -distance; dy <= distance; dy++) {
        player.y = friend.y + dy;
        tag = undefined;
        arena.draw(game, viewer.id, command, preview, 1, 0, !hover, path, label, undefined, false, roleFor);
        // In a group, labels slide sideways or below the player to avoid
        // covering faces. The crown must stay fixed beside the name. For
        // unobstructed and hover passes it stays fixed above the player.
        const fixed = clear || hover;
        const anchor = fixed ? player : tag;
        if (!anchor) throw Error("Missing player label at " + dy);
        const x = anchor.x - arena.x,
          y = anchor.y - arena.y;
        const pixels = arena.ctx.getImageData(x - 48, y - (fixed ? 64 : 20), 96, 40).data;
        const crown = [];
        for (let i = 0; i < pixels.length; i += 4) {
          const color = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
          if (color === 0xffcf50 || color === 0x72f5cd) crown.push(i, color);
        }
        if (!crown.length) throw Error("Missing " + role + " crown at " + dy);
        frames.add(crown.join(","));
      }
      return frames.size;
    }
    return {
      clear: walk(2, "both", { clear: true }),
      passing: walk(2, "area"),
      stacked: walk(3, "both", { local: true }),
      group: walk(4, "host"),
      crowd: walk(13, "host", { hover: true }),
    };
  }, idle());
  assert.deepEqual(
    counts,
    { clear: 1, passing: 1, stacked: 1, group: 1, crowd: 1 },
    "crown shape and position",
  );
}
