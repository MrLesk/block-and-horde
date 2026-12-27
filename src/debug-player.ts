import { H, HZ, W, idle, type World } from "./game.ts";
import { Room, type Packet } from "./room.ts";

// This is another client of the room. It joins over the invite path and
// has its own seat, connections, local camera and coordinator workers.
// It only steers from what that seat can see.
export class DebugPlayer {
  readonly room: Room;
  private world?: World;
  private paused = false;
  private serial = 0;
  private timer: number;

  constructor(
    code: string,
    readonly name: string,
    failed: () => void,
  ) {
    const r = (this.room = new Room(false, code, {
      ready: () => {
        if (!r.debug) r.failure("closed");
      },
      rank: () => 1,
      world: () => this.world,
      paused: () => this.paused,
      join: (id) => {
        if (!r.host) r.setProfile(name);
        else this.welcome(id);
      },
      leave: () => {
        if (!r.host) r.failure("closed");
        else if (!this.world) r.lobby(1 + r.paths.size);
      },
      connection() {},
      packet: (id, msg) => {
        if (msg.type === "state") {
          this.world = msg.world ?? undefined;
          this.paused = msg.paused;
        } else if (r.host && msg.type === "sync") this.welcome(id);
      },
      resume: () => this.welcome(),
      transfer: () => r.names.set(r.id, name),
      regions: {
        screen: () => [480, 360],
        view: ({ w }, initial, _, paused) => {
          this.world = w;
          if (initial) this.paused = paused;
        },
        pause: (paused) => {
          this.paused = paused;
        },
        member() {},
        restore: (w, _, paused) => {
          this.world = w;
          this.paused = paused;
          this.welcome();
        },
      },
      fail: () => {
        clearInterval(this.timer);
        failed();
      },
    }));
    r.regions.enabled = r.sharding = r.observeAreas = true;
    this.timer = window.setInterval(() => this.move(), 1000 / HZ);
  }

  private welcome(id?: number) {
    const r = this.room;
    if (!r.host) return;
    if (!this.world) return r.lobby(1 + r.paths.size, id);
    if (!this.world.over) return;
    const state: Packet = {
      type: "state",
      areaVersion: 2,
      roster: [r.id, ...r.paths.keys()],
      names: r.names.snapshot(),
      paths: [...r.paths],
      world: this.world,
      paused: false,
    };
    if (id) r.send(id, state);
    else r.broadcast(state);
  }

  private move() {
    const w = this.world,
      r = this.room;
    if (!w || w.over || this.paused || !r.regions.running) return;
    const p = w.players.find((p) => p.id === r.id);
    if (!p?.health) return;
    // Cross the middle of the map in opposite directions, even during
    // build time. Keep away from the spawn point between crossings.
    const leg = (Math.floor(w.tick / (HZ * 2)) + r.id * 2 + Math.floor(r.id / 3)) % 4;
    const move = (delta: number) => (Math.abs(delta) > 5 ? Math.sign(delta) : 0);
    r.regions.submit({
      ...idle(),
      dx: move(W / 2 + (leg < 2 ? 80 : -80) - p.x),
      dy: move(H / 2 + (leg === 1 || leg === 2 ? 54 : -54) - p.y),
      fire: w.intermission ? 0 : 2,
      sample: ++this.serial & 65535,
    });
  }

  close(reason: "leave" | "disconnect" = "leave") {
    clearInterval(this.timer);
    this.room.close(reason);
  }
}
