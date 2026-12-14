import { HZ } from "../game.ts";
import type { Runtime } from "./runtime.ts";
import type { Preview } from "./resize.ts";

export type Drain = { id: number; growing: boolean; draft?: Preview };
const period = 1000 / HZ;

// Both execution locations use the same fixed-step clock. The room grants
// permission, never a tick count. A sleeping tab cannot replay a long burst.
export class AreaClock {
  due = 0;
  stepMs = 0;
  drawMs = 0;
  steps = 0;
  reset() {
    this.due = performance.now() + period;
  }
  run(rt: Runtime, now: number, granted: boolean, paused: boolean, stop?: Drain) {
    this.steps = this.stepMs = this.drawMs = 0;
    let seal;
    if (stop) {
      if (rt.primary && granted) seal = rt.seal(stop.growing, stop.draft);
    } else if (rt.primary && !paused && granted) {
      if (this.due < now - 5 * period) this.due = now;
      if (this.due <= now) {
        const start = performance.now();
        do {
          rt.tick();
          this.steps++;
          this.due += period;
        } while (this.due <= now);
        this.stepMs = (performance.now() - start) / this.steps;
      }
    } else if (paused) rt.checkpoint();
    const start = performance.now();
    rt.draw(paused);
    this.drawMs = performance.now() - start;
    return seal;
  }
}
