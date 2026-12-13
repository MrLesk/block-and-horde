import { FENCE_MS, LEASE_MS, PULSE, PULSE_INTERVAL } from "./session.ts";

// One coordinator renews its authority. Guests use the normal stream as
// proof of life and ask for a check only after a sustained gap. The service
// independently verifies the host's age before it ever starts an election.
export class Heartbeat {
  private sent = 0;
  private confirmed = 0;
  private activity = 0;
  private suspect = 0;
  private timer = 0;
  private owner = false;

  attach(socket: WebSocket, owner: boolean, requested: number, idle: () => void) {
    this.stop();
    this.owner = owner;
    // The setup reply (or winning ballot) is the initial grant. Its request
    // necessarily predates the service accepting this owner.
    this.confirmed = owner ? requested : 0;
    this.activity = Date.now();
    const check = (first = false) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      if (owner) {
        if (this.sent && now - this.sent >= LEASE_MS) {
          // A half-open socket may never deliver a close event.
          this.stop();
          socket.close();
          return;
        }
        if (!this.sent && (first || now - this.confirmed >= PULSE_INTERVAL)) {
          this.sent = now;
          socket.send(PULSE);
        }
        if (this.valid && now - this.activity >= PULSE_INTERVAL) {
          this.activity = now;
          idle();
        }
      } else if (now - this.activity > FENCE_MS && now - this.suspect >= 3500) {
        this.suspect = now;
        idle();
      }
    };
    this.timer = window.setInterval(check, 1000);
    check(true);
  }
  seen() {
    this.activity = Date.now();
  }
  acknowledge() {
    if (!this.sent) return;
    // Use the time of the request. Queued replies delivered when a sleeping
    // tab wakes cannot extend a grant that expired while it was asleep.
    this.confirmed = this.sent;
    this.sent = 0;
  }
  get valid() {
    if (!this.owner) return true;
    const age = Date.now() - this.confirmed;
    return age >= 0 && age < LEASE_MS;
  }
  stop() {
    clearInterval(this.timer);
    this.sent = 0;
  }
}
