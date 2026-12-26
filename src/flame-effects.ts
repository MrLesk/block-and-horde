import { equipment, FLAMETHROWER, HZ, type Command, type Game } from "./game.ts";

// The simulation emits damage pulses, not separate jets. Give auto-fire
// (the slowest cadence) another two ticks for a late frame or packet.
const hold = ((equipment[FLAMETHROWER].auto + 2) * 1000) / HZ;
const fade = 55;

export class FlameJet {
  readonly gun = FLAMETHROWER;
  x = 1;
  y = 0;
  started = 0;
  until = 0;
  // A jet is also the shooter's aim. Use the same angle and interpolated
  // position as the held weapon, including when a teammate is moving.
  px = 0;
  py = 0;
  strength = 1;

  pulse(now: number, x: number, y: number) {
    if (now >= this.until) this.started = now;
    this.x = x;
    this.y = y;
    this.until = now + hold + fade;
  }
  follow(now: number, input: Command, mouse: boolean) {
    if (input.fire === 2) return; // The simulation chooses the auto-fire target.
    if (!input.fire || input.slot !== FLAMETHROWER) {
      // A quick tap can be released before its first painted frame.
      this.until = Math.min(this.until, Math.max(this.started + 32, now) + fade);
      return;
    }
    const dx = input.ax;
    // Controls.read adds the muzzle offset only when consuming a mouse shot.
    const dy = input.ay + (mouse ? 7 : 0);
    const length = Math.hypot(dx, dy);
    if (length) {
      this.x = dx / length;
      this.y = dy / length;
    }
  }
  opacity(now: number) {
    return Math.max(0, Math.min(1, (this.until - now) / fade));
  }
}

export function drawFlame(
  c: CanvasRenderingContext2D,
  game: Game,
  jet: FlameJet,
  tip: { x: number; y: number },
  now: number,
  reduced: boolean,
) {
  const { px, py, x: ux, y: uy } = jet;
  const reach = game.ray(px, py, ux, uy, equipment[FLAMETHROWER].range);
  const muzzle = tip.x * ux + tip.y * uy;
  if (reach <= muzzle) return;
  const elapsed = Math.max(0, now - jet.started);
  const phase = reduced ? 0.35 : elapsed / 215;
  const length = (reach - muzzle) * (reduced ? 1 : Math.min(1, 0.6 + elapsed / 100));
  c.save();
  c.globalAlpha = jet.opacity(now) * jet.strength;
  c.translate(px + tip.x, py - 8 + tip.y);
  c.rotate(Math.atan2(uy, ux));
  // The nozzle is two pixels above the grip. The held sprite flips to aim left.
  c.translate(0, ux < 0 ? 2 : -2);
  // Overlap adjacent strips slightly to avoid dark seams on diagonal shots.
  for (let d = 0; d < length; d += 3) {
    const t = d / length;
    const flicker = Math.sin(d * 0.35 - phase * 18);
    const center = Math.round(Math.sin(d * 0.13 - phase * 9) * 2 * t);
    const taper = Math.min(1, (1 - t) * 9);
    const width = Math.max(2, Math.round((2 + 7 * t + flicker) * taper));
    const core = Math.max(1, Math.round(width * (0.7 - 0.35 * t)));
    const step = Math.min(3.75, length - d);
    c.fillStyle = flicker > 0.2 ? "#ff6d2b" : "#e04a28";
    c.fillRect(d, center - Math.floor(width / 2), step, width);
    c.fillStyle = t < 0.28 ? "#fff1be" : t < 0.7 ? "#ffc35e" : "#ff9e43";
    c.fillRect(d, center - Math.floor(core / 2), step, core);
  }
  if (length > 24) {
    c.fillStyle = "#ffb052";
    for (let i = 0; i < 4; i++) {
      const t = (phase * 0.6 + i * 0.27) % 1;
      const d = Math.floor(length * (0.73 + 0.25 * t));
      const side = (i % 2 ? 1 : -1) * Math.round(3 + 3 * t);
      c.fillRect(d, side, 2, 1);
    }
  }
  c.restore();
}
