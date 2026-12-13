import { clearTimeout as cancel, setTimeout as schedule } from "node:timers";

// Node can process a long batch of native channel callbacks before checking
// timers. Keep the usual timers and also service expired browser deadlines
// between callbacks. Only short timers can affect a single game step.
export function browserTimers(clock = () => performance.now()) {
  const pending = new Map();
  return {
    setTimeout(callback, ms, ...args) {
      if (!(ms > 0 && ms <= 1000 / 30)) return schedule(callback, ms, ...args);
      const deadline = clock() + ms;
      const timer = schedule(run, ms);
      function run() {
        if (pending.delete(timer)) callback(...args);
      }
      pending.set(timer, { deadline, run });
      return timer;
    },
    clearTimeout(timer) {
      pending.delete(timer);
      cancel(timer);
    },
    check(now) {
      for (const [timer, task] of pending) {
        if (now < task.deadline) continue;
        cancel(timer);
        task.run();
      }
    },
  };
}
