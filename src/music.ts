import { BREAK_TICKS, coord, S, type World } from "./game.ts";

export type Cue = { section: "menu" | "fight" | "build"; wave: number; intensity: number };

// Only the local player's surroundings affect the mix. Never touch the spawn RNG.
export function musicCue(world: World | null, id: number): Cue | null {
  if (!world) return { section: "menu", wave: 0, intensity: 0 };
  if (world.over) return null;
  const { wave, intermission } = world;
  // Keep the drum fill in the last 1.6 seconds even during the longer opening.
  if (intermission) return { section: "build", wave, intensity: Math.max(0, 1 - intermission / BREAK_TICKS) };
  const p = world.players.find((player) => player.id === id);
  let intensity = 0.12 + Math.min(0.32, (wave - 1) * 0.04);
  if (p) {
    if (p.health < 35) intensity += 0.24;
    for (const z of world.zombies) {
      const d = (coord(z.x) - p.x) ** 2 + (coord(z.y) - p.y) ** 2;
      if (d < (S * 15) ** 2) intensity += d < (S * 7) ** 2 ? 0.15 : 0.036;
      if (intensity >= 1) break;
    }
  }
  return { section: "fight", wave, intensity: Math.min(1, intensity) };
}

// 150 BPM, 16 steps per bar. The eight-second building break is five bars.
const stepTime = 0.1;
const tau = Math.PI * 2;
const sin = (cycles: number) => Math.sin(tau * cycles);
const pitch = (note: number) => 440 * 2 ** ((note - 69) / 12);

// Render each instrument once. Notes reuse these small buffers at different pitches.
function instruments(ctx: BaseAudioContext) {
  const rate = 32000;
  let seed = 41;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;
  function sample(length: number, fn: (time: number) => number) {
    const buffer = ctx.createBuffer(1, Math.ceil(length * rate), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      data[i] = fn(t) * Math.min(1, 2000 * t, 80 * (length - t));
    }
    return buffer;
  }
  let previous = 0;
  function highNoise() {
    const n = noise(),
      high = n - previous;
    previous = n;
    return high * 0.5;
  }
  return {
    kick: sample(
      0.36,
      (t) =>
        Math.tanh(1.7 * sin(48 * t + 3.6 * (1 - Math.exp(-50 * t)))) * Math.exp(-12 * t) +
        highNoise() * 0.45 * Math.exp(-290 * t),
    ),
    snare: sample(0.27, (t) => {
      const body = sin(174 * t + 0.9 * (1 - Math.exp(-80 * t))) * Math.exp(-25 * t);
      const snap = 0.54 * noise() + 0.19 * highNoise();
      const clap = t < 0.035 ? 0.6 + 0.4 * sin(t * 85) : 1;
      return 0.76 * body + snap * Math.exp(-14 * t) * clap;
    }),
    hat: sample(0.1, (t) => highNoise() * Math.exp(-58 * t)),
    wash: sample(1, (t) => (highNoise() + 0.18 * noise()) * Math.exp(-4.5 * t)),
    bass: sample(0.8, (t) => {
      const x = t * pitch(29);
      const bite = 0.14 * Math.exp(-19 * t) + 0.034;
      const growl = sin(2 * x + bite * sin(4 * x)) + 0.38 * sin(x * 3.01);
      return (0.62 * sin(x) + 0.38 * Math.tanh(2.4 * growl)) * Math.exp(-1.7 * t);
    }),
    // Two detuned fifths driven through a soft clip, with a short plucked attack.
    riff: sample(0.65, (t) => {
      const x = t * pitch(41) + 0.06 * (1 - Math.exp(-90 * t));
      const pair = sin(x) + 0.8 * sin(x * 1.5) + 0.72 * sin(x * 2.003) + 0.62 * sin(x * 2.994);
      const drive = Math.tanh((1.45 + 1.1 * Math.exp(-18 * t)) * pair);
      return (0.67 * drive + 0.2 * sin(4 * x) + 0.12 * sin(3 * x)) * Math.exp(-5.4 * t);
    }),
    keys: sample(1.6, (t) => {
      const x = t * pitch(65);
      const bell = sin(x + 0.19 * sin(3.003 * x) * Math.exp(-11 * t));
      return (0.66 * bell + 0.18 * sin(2.005 * x) + 0.16 * sin(x * 0.995)) * Math.exp(-5.3 * t);
    }),
    pad: sample(3.2, (t) => {
      const x = t * pitch(53);
      return (
        (0.4 * sin(x) + 0.25 * sin(x * 1.005) + 0.25 * sin(x * 0.996) + 0.1 * sin(x * 2.003)) *
        (1 - Math.exp(-9 * t)) *
        Math.exp(-0.75 * t)
      );
    }),
    lead: sample(1.45, (t) => {
      const x = t * pitch(72) + 0.13 * Math.exp(-95 * t) + 0.045 * sin(t * 5.4);
      const edge = 0.16 * Math.exp(-6 * t) + 0.05;
      return (
        Math.tanh(
          1.7 *
            (sin(x + edge * sin(2 * x)) + 0.48 * sin(x * 1.004) + 0.33 * sin(2.99 * x) + 0.2 * sin(5.02 * x)),
        ) * Math.exp(-2.55 * t)
      );
    }),
  };
}
type Kit = ReturnType<typeof instruments>;

// Bass note, then the four chord tones. The last bar pulls back into F minor.
const fm = [29, 53, 56, 60, 67],
  db = [25, 53, 56, 61, 65],
  ab = [32, 51, 56, 60, 63],
  eb = [27, 51, 55, 58, 65],
  bb = [34, 53, 58, 61, 68],
  c = [36, 52, 55, 58, 64];
const changes = [fm, fm, db, eb, fm, ab, db, c, bb, db, fm, eb, db, bb, eb, c];
const bassLines = [
  [0, -1, -1, 0, -1, -1, 12, -1, 0, -1, 7, -1, 0, -1, 12, 7],
  [0, -1, 12, -1, -1, 0, 0, -1, -1, 7, -1, 0, 12, -1, 7, -1],
  [0, -1, -1, 12, -1, -1, 0, -1, 7, -1, 0, -1, -1, 0, 12, -1],
  [0, -1, 0, -1, -1, 7, -1, 12, 0, -1, -1, 0, -1, 7, -1, 12],
];
const hook = [
  [72, 0, 0, 75, 0, 0, 77, 0, 0, 0, 75, 0, 72, 0, 0, 0],
  [0, 0, 68, 0, 0, 70, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0],
  [73, 0, 0, 72, 0, 0, 68, 0, 0, 0, 65, 0, 68, 0, 0, 0],
  [0, 0, 67, 0, 0, 70, 0, 0, 75, 0, 0, 0, 0, 70, 72, 0],
];
const answer = [
  [77, 0, 0, 0, 0, 0, 73, 0, 0, 0, 72, 0, 0, 0, 68, 0],
  [70, 0, 0, 72, 0, 0, 68, 0, 0, 0, 0, 0, 65, 0, 0, 0],
  [0, 0, 68, 0, 0, 72, 0, 0, 75, 0, 0, 77, 0, 0, 0, 0],
  [79, 0, 0, 0, 0, 0, 76, 0, 0, 0, 72, 0, 0, 0, 67, 0],
];
const arp = [1, 3, 2, 4, 3, 2, 4, 3];

// Every part shares one clock and one fader, independent of the effects bus.
class Band {
  readonly output: GainNode;
  private left: StereoPannerNode;
  private right: StereoPannerNode;
  private kit: Kit;
  private ctx: BaseAudioContext;
  constructor(ctx: BaseAudioContext, kit: Kit) {
    this.ctx = ctx;
    this.kit = kit;
    this.output = ctx.createGain();
    this.output.connect(ctx.destination);
    this.left = ctx.createStereoPanner();
    this.right = ctx.createStereoPanner();
    this.left.pan.value = -0.5;
    this.right.pan.value = 0.5;
    this.left.connect(this.output);
    this.right.connect(this.output);
  }
  private play(name: keyof Kit, time: number, level: number, shift = 0, length = 0, pan = 0) {
    if (level <= 0.001) return;
    const voice = this.ctx.createBufferSource(),
      gain = this.ctx.createGain();
    voice.buffer = this.kit[name];
    voice.playbackRate.value = 2 ** (shift / 12);
    voice.connect(gain);
    gain.connect(pan < 0 ? this.left : pan > 0 ? this.right : this.output);
    gain.gain.setValueAtTime(level, time);
    voice.start(time);
    if (length) {
      const end = time + length;
      gain.gain.setValueAtTime(level, end);
      gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.035);
      voice.stop(end + 0.04);
    }
  }
  step(cue: Cue, step: number, time: number) {
    const { section, intensity, wave } = cue;
    const fight = section === "fight",
      build = section === "build";
    const i = step % 16;
    const bar = (Math.floor(step / (fight ? 16 : 32)) + 4 * (Math.max(1, wave) - 1)) % 16;
    const chord = changes[bar],
      root = chord[0];
    const down = i === 0;
    const hot = fight ? Math.max(0, (intensity - 0.38) / 0.62) : 0;
    if (down && (fight || step % 32 === 0)) {
      for (let n = 1; n <= 4; n++)
        this.play("pad", time, fight ? 0.105 : 0.135, chord[n] - 53, fight ? 1.54 : 3.1, n % 2 ? 1 : -1);
      if (!fight) this.play("bass", time, 0.16, root - 29, 0.57);
      if (fight && bar % 4 === 0) this.play("wash", time, 0.31);
    }
    if (i % (fight ? 2 : 4) === 0) {
      const n = arp[(step / (fight ? 2 : 4)) % 8];
      const shift = chord[n] + 12 - 65;
      const vol = (fight ? 0.095 : 0.15) * (i % 4 ? 1 : 0.78);
      this.play("keys", time, vol, shift, 0, -1);
      this.play("keys", time + 0.3, vol * 0.36, shift, 0, 1);
    }
    if (!fight) {
      if (build && intensity > 0.8 && (i % 2 === 0 || intensity > 0.94))
        this.play("snare", time, (intensity - 0.8) * 1.7, -4 + i / 3);
      return;
    }
    const offset = bassLines[bar % 4][i];
    if (offset >= 0)
      this.play(
        "bass",
        time,
        (offset ? 0.26 : 0.4) + 0.09 * intensity,
        root + offset - 29,
        i % 4 ? 0.085 : 0.16,
      );
    const kick = down || i === 6 || (i === 10 && bar % 2 === 0) || (i === 9 && bar % 2 === 1);
    if (kick) this.play("kick", time, 0.78);
    if (i === 4 || i === 12) this.play("snare", time, 0.64);
    if (i % 2 === 0) this.play("hat", time, i % 4 ? 0.38 : 0.19, i % 4 ? 0 : -2, 0, 1);
    if (i % 4 === 2) this.play("wash", time, 0.11 * intensity, 2, 0.085, -1);
    // Off-beat accents answer the main beat as the horde closes in.
    if (i % 2) this.play("hat", time + 0.006, hot * 0.32, 2, 0, -1);
    if (i === 3 || i === 14) this.play("kick", time, hot * 0.48, 1);
    if (i === 7 || i === 11) this.play("snare", time, hot * 0.23, -2);
    if (i === 0 || i === 2 || i === 3 || i === 6 || i === 8 || i === 11 || i === 14) {
      const shift = i === 11 || (i === 14 && bar % 2) ? 7 : 0;
      this.play(
        "riff",
        time,
        hot * (down || i === 8 ? 0.35 : 0.26),
        root - 29 + shift,
        down || i === 6 ? 0.142 : 0.067,
      );
    }
    if (bar % 4 === 3 && i > 12) this.play("snare", time, 0.15 + 0.11 * (i - 13), i - 16);
    const melody = bar < 7 || bar === 11 ? hook : answer;
    const row = melody[bar % 4];
    const note = row[i];
    if (note && (bar % 8 < 4 || intensity > 0.68)) {
      const level = 0.115 + intensity * 0.07;
      this.play("lead", time, level, note - 72, 0.21);
      this.play("lead", time + 0.3, level * 0.24, note - 72, 0.16, 1);
    }
  }
}

export class Music {
  private ctx: AudioContext;
  private kit: Kit;
  private band?: Band;
  private cue?: Cue;
  private timer?: number;
  private next = 0;
  private step = 0;
  private heat = 0;
  private level = 0;
  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.kit = instruments(ctx);
  }
  set(cue: Cue | null, volume: number) {
    if (!cue) {
      if (!this.band) return;
      clearInterval(this.timer);
      const { output } = this.band;
      output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008);
      window.setTimeout(() => output.disconnect(), 100);
      this.band = this.cue = undefined;
      return;
    }
    if (this.cue?.section !== cue.section || this.cue.wave !== cue.wave) {
      this.step = 0;
      this.heat = cue.intensity;
    }
    this.cue = cue;
    const level = 0.19 * volume;
    if (!this.band) {
      this.band = new Band(this.ctx, this.kit);
      this.band.output.gain.value = level;
      this.next = 0;
      this.timer = window.setInterval(() => this.schedule(), 40);
    } else if (level !== this.level) {
      // Smooth slider movements without restarting the current phrase.
      this.band.output.gain.setTargetAtTime(level, this.ctx.currentTime, 0.008);
    }
    this.level = level;
  }
  private schedule() {
    if (!this.band || !this.cue) return;
    const now = this.ctx.currentTime;
    if (!this.next) this.next = now + 0.015;
    // Schedule ahead on the audio clock. Skip missed steps instead of replaying them in a burst.
    if (this.next < now) {
      const missed = Math.ceil((now - this.next) / stepTime);
      this.step += missed;
      this.next += missed * stepTime;
    }
    while (this.next < now + 0.18) {
      const delta = this.cue.intensity - this.heat;
      this.heat += delta * (delta > 0 ? 0.55 : 0.15);
      this.band.step({ ...this.cue, intensity: this.heat }, this.step++, this.next);
      this.next += stepTime;
    }
  }
}
