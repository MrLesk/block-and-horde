import { gore, BAZOOKA, FLAMETHROWER, MINIGUN, UZI, SHOTGUN, SNIPER, LAUNCHER, TURRET, type Effect, type World } from "./game.ts";
import { Music, musicCue, type Cue } from "./music.ts";
export function saved(key: string) {
  try {
    return localStorage.getItem("bh-" + key);
  } catch {
    return null;
  }
}
export function save(key: string, value: string) {
  try {
    localStorage.setItem("bh-" + key, value);
  } catch {}
}

// 100% preserves the original balance between music and effects.
function volume(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100;
}
export let effectsVolume = volume(Number(saved("effects-volume") || 100));
export let musicVolume = volume(Number(saved("music-volume") || 100));
let ctx: AudioContext | undefined, bus: GainNode, noise: AudioBuffer;
export let muted = saved("mute") === "yes";
// Respect the old single mute setting until the player chooses their own mix.
export let musicMuted = (saved("music-mute") ?? saved("mute")) === "yes";
let music: Music | undefined;
let cue: Cue | null = null;
// A host page can temporarily silence both channels without changing the saved mix.
let hostMuted = false;
export function setHostMuted(value: boolean) {
  hostMuted = value;
  applyEffects();
  applyMusic();
}
function applyEffects() {
  if (bus) bus.gain.value = muted || hostMuted ? 0 : 0.42 * (effectsVolume / 100);
}
function applyMusic() {
  const current = musicMuted || hostMuted ? null : cue;
  if (ctx && current) music ??= new Music(ctx);
  music?.set(current, musicVolume / 100);
}
export function setEffectsVolume(value: number) {
  effectsVolume = volume(value);
  save("effects-volume", String(effectsVolume));
  applyEffects();
}
export function setMusicVolume(value: number) {
  musicVolume = volume(value);
  save("music-volume", String(musicVolume));
  applyMusic();
}
export function updateMusic(world: World | null, id: number, silent: boolean) {
  if (silent || !world) setFlame(0);
  cue = silent ? null : musicCue(world, id);
  applyMusic();
}
// Guests following a link can reach the arena without clicking a menu.
// On a cold audio device, opening the context on their first move can
// block both input and delivery of co-op confirmations for several ticks.
// Prepare it before joining. No notes or effects start until a gesture.
let prepared: { context: AudioContext; music?: Music } | undefined;
function createContext() {
  try {
    return new AudioContext();
  } catch {
    // Some browsers require a gesture even to construct the context.
    // If audio is unavailable the player must still be able to move.
    return undefined;
  }
}
export function prepareInviteAudio() {
  if (ctx || prepared || (muted && musicMuted) || !window.AudioContext) return;
  const context = createContext();
  // Music builds the instrument samples synchronously. Do that work in
  // the lobby too, but leave playback disconnected until unlock().
  if (context) prepared = { context, music: musicMuted ? undefined : new Music(context) };
}
export function unlock() {
  if ((muted && musicMuted) || !window.AudioContext) return;
  if (!ctx) {
    if (prepared && prepared.context.state !== "closed") {
      ctx = prepared.context;
      music = prepared.music;
    } else ctx = createContext();
    prepared = undefined;
    if (!ctx) return;
    bus = ctx.createGain();
    applyEffects();
    bus.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const v = noise.getChannelData(0);
    for (let i = 0; i < v.length; i++) v[i] = Math.random() * 2 - 1;
    applyMusic();
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}
export function toggle() {
  if (saved("music-mute") === null) save("music-mute", musicMuted ? "yes" : "no");
  muted = !muted;
  save("mute", muted ? "yes" : "no");
  unlock();
  applyEffects();
  if (!muted) tone(410, 730, 0.12, 0.19, "triangle");
}
export function toggleMusic() {
  musicMuted = !musicMuted;
  save("music-mute", musicMuted ? "yes" : "no");
  if (!musicMuted) unlock();
  applyMusic();
}
function tone(
  start: number,
  end: number,
  time: number,
  vol = 0.14,
  shape: OscillatorType | "noise" = "square",
  delay = 0,
) {
  if (!ctx || muted || hostMuted || !effectsVolume) return;
  const t = ctx.currentTime + delay;
  const gain = ctx.createGain();
  gain.connect(bus);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + time);
  if (shape === "noise") {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(start, t);
    filter.frequency.exponentialRampToValueAtTime(end, t + time);
    source.buffer = noise;
    source.connect(filter);
    filter.connect(gain);
    source.start(t);
    source.stop(t + time);
  } else {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + time);
    osc.type = shape;
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + time);
  }
}
// Mix all visible jets into one continuous filtered rush. Renew its safety
// stop periodically so a suspended page cannot leave a looping sound behind.
let rush: { noise: AudioBufferSourceNode; gain: GainNode; level: number; stop: number } | undefined;
export function setFlame(level: number) {
  if (!ctx || !bus?.gain.value) level = 0;
  if (!ctx || (!rush && !level)) return;
  const t = ctx.currentTime;
  if (rush && t >= rush.stop) rush = undefined;
  if (!level) {
    if (rush) {
      rush.gain.gain.setTargetAtTime(0, t, 0.012);
      rush.noise.stop(t + 0.06);
      rush = undefined;
    }
    return;
  }
  if (!rush) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 980;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(bus);
    source.start(t);
    rush = { noise: source, gain, level: 0, stop: t };
  }
  if (level !== rush.level) {
    rush.gain.gain.setTargetAtTime(level * 0.16, t, 0.012);
    rush.level = level;
  }
  if (rush.stop - t < 0.25) {
    rush.stop = t + 0.5;
    rush.noise.stop(rush.stop);
  }
}
export function select() {
  tone(282, 374, 0.085, 0.12);
}
export function reward() {
  for (const [i, note] of [392, 523, 659, 784].entries())
    tone(note, note, i === 3 ? 0.4 : 0.15, 0.16, "triangle", i * 0.065);
}
export function defeat() {
  for (let k = 0; k < 4; k++) tone([330, 247, 165, 110][k], 62, 0.65, 0.3, "triangle", k * 0.14);
}
export function colossus() {
  // A low double footfall followed by a ragged growl.
  for (const start of [0, 0.38]) {
    tone(120, 32, 0.48, 0.52, "triangle", start);
    tone(1100, 70, 0.36, 0.4, "noise", start);
  }
  tone(114, 38, 1.5, 0.2, "sawtooth", 0.48);
  tone(146, 41, 1.25, 0.13, "sawtooth", 0.56);
}
// Cap overlapping turret shots and explosions, including bursts spread
// across consecutive updates.
let nextTurret = 0,
  nextBlast = 0,
  nextLauncher = 0,
  nextCloud = 0;
export function effect(e: Effect, own: number) {
  const strength = e.who === own ? 1 : 0.4;
  switch (e.type) {
    case "pickup":
      if (e.who === own) {
        tone(523, 523, 0.11, 0.2, "triangle");
        tone(784, 784, 0.11, 0.2, "triangle", 0.06);
        tone(1047, 1047, 0.2, 0.18, "triangle", 0.12);
      }
      break;
    case "toss":
      tone(550, 170, 0.22, 0.18 * strength, "noise");
      tone(380, 660, 0.11, 0.1 * strength, "triangle");
      break;
    case "burst":
      if (e.radius === gore.radius) {
        if (performance.now() < nextCloud) break;
        nextCloud = performance.now() + 90;
        tone(410, 46, 0.34, 0.3 * strength, "triangle");
        tone(2180, 110, 0.22, 0.34 * strength, "noise");
        tone(540, 115, 0.14, 0.12 * strength, "triangle", 0.075);
        break;
      }
      if (performance.now() < nextBlast) break;
      nextBlast = performance.now() + 45;
      tone(3300, 100, 0.32, 0.64 * strength, "noise");
      tone(145, 33, 0.48, 0.65 * strength, "triangle");
      tone(780, 52, 0.38, 0.48 * strength, "noise", 0.055);
      break;
    case "fire":
      if (e.pellet) break;
      if (e.gun === TURRET) {
        if (performance.now() < nextTurret) break;
        nextTurret = performance.now() + 55;
        tone(630, 150, 0.065, 0.16 * strength, "triangle");
        tone(5400, 620, 0.055, 0.21 * strength, "noise");
        break;
      }
      if (e.gun === LAUNCHER) {
        // A hollow launch, then two short clicks as the next chamber turns.
        // The separate blast sound comes from the actual impact.
        if (e.who !== own && performance.now() < nextLauncher) break;
        nextLauncher = performance.now() + 55;
        tone(215, 54, 0.18, 0.58 * strength, "triangle");
        tone(1650, 130, 0.17, 0.52 * strength, "noise");
        tone(390, 105, 0.12, 0.16 * strength, "sine", 0.014);
        tone(3900, 740, 0.05, 0.2 * strength, "noise", 0.095);
        tone(5600, 1400, 0.048, 0.15 * strength, "noise", 0.14);
        break;
      }
      if (e.gun === SNIPER) {
        tone(8400, 680, 0.1, 0.56 * strength, "noise");
        tone(245, 39, 0.35, 0.5 * strength, "triangle");
        tone(3200, 240, 0.32, 0.24 * strength, "noise", 0.065);
        tone(3400, 920, 0.065, 0.13 * strength, "noise", 0.33);
        tone(1700, 4800, 0.05, 0.12 * strength, "noise", 0.43);
        break;
      }
      if (e.gun === SHOTGUN) {
        tone(186, 36, 0.31, 0.55 * strength, "triangle");
        tone(5200, 110, 0.26, 0.58 * strength, "noise");
        tone(2600, 890, 0.09, 0.18 * strength, "noise", 0.24);
        tone(1900, 3100, 0.085, 0.14 * strength, "noise", 0.33);
        break;
      }
      if (e.gun === BAZOOKA) {
        tone(62, 33, 0.26, 0.5 * strength, "sawtooth");
        tone(480, 4300, 0.36, 0.8 * strength, "noise");
        break;
      }
      if (e.gun === MINIGUN) {
        tone(154, 57, 0.07, 0.25 * strength, "triangle");
        tone(4500, 105, 0.058, 0.28 * strength, "noise");
        break;
      }
      if (e.gun === FLAMETHROWER) break; // The visible jet drives setFlame().
      if (e.gun === UZI) {
        tone(185, 56, 0.09, 0.28 * strength, "triangle");
        tone(4900, 210, 0.082, 0.36 * strength, "noise");
        tone(3100, 1400, 0.032, 0.1 * strength, "noise", 0.044);
        break;
      }
      tone(174, 30, 0.135, 0.34 * strength, "triangle");
      tone(3300, 70, 0.115, 0.39 * strength, "noise");
      tone(700, 107, 0.06, 0.044 * strength);
      break;
    case "hit":
    case "kill":
      if (e.burst) break; // A crowd hit gets one sound for the whole group.
      tone(680, 73, 0.18, 0.28 * strength, "noise");
      if (e.type === "kill") tone(155, 35, 0.18, 0.25 * strength, "triangle");
      break;
    case "ouch":
    case "down":
      if (e.armor) {
        // A short metal tap. Add a crack on the last point and keep the
        // ordinary injury sound only when some damage reaches health.
        tone(2150, 1120, 0.09, 0.13 * strength, "triangle");
        tone(5300, 800, 0.08, 0.27 * strength, "noise");
        if (e.armor !== "block") tone(1900, 145, 0.14, 0.32 * strength, "noise", 0.055);
        if (e.armor === "block" || e.armor === "depleted") break;
      }
      if (e.tx !== undefined) tone(120, 1480, 0.14, 0.28 * strength, "noise");
      tone(160, 42, 0.35, 0.15 * strength, "sawtooth");
      tone(480, 70, 0.21, 0.6 * strength, "noise");
      break;
    case "place":
    case "repair":
    case "remove":
      tone(140, 72, 0.19, 0.28, "triangle");
      tone(2800, 500, 0.13, 0.4, "noise");
      tone(205, 60, 0.13, 0.17, "square", 0.095);
      break;
    case "barricade":
      tone(720, 1150, 0.09, 0.07, "square", 0.055);
      break;
    case "windup":
      // A rising growl leads into the rush. No scheduled hit: a kill
      // during the warning cancels the landing.
      tone(53, 141, 0.94, 0.22, "sawtooth");
      tone(59, 157, 0.9, 0.25, "triangle");
      tone(240, 1600, 0.74, 0.19, "noise");
      break;
    case "crash":
      tone(180, 34, 0.61, 0.72, "triangle");
      tone(1100, 53, 0.46, 0.52, "noise");
      tone(94, 36, 0.46, 0.24, "sawtooth", 0.055);
      tone(1200, 65, 0.29, 0.23, "noise", 0.16);
      break;
    case "slam":
      tone(155, 30, 0.44, 0.8, "triangle");
      tone(740, 52, 0.33, 0.48, "noise");
      tone(103, 46, 0.18, 0.22, "sawtooth", 0.035);
      break;
    case "chip":
      tone(1850, 280, 0.1, 0.13, "noise");
      break;
    case "shatter":
    case "break":
      tone(1980, 132, 0.35, 0.45, "noise");
      tone(184, 40, 0.28, 0.19, "sawtooth");
      break;
    case "wave":
      tone(132, 131, 0.65, 0.14, "sawtooth");
      tone(196, 194, 0.58, 0.135, "sawtooth", 0.16);
      break;
    case "revive":
      tone(330, 830, 0.46, 0.24, "triangle");
      break;
    case "error":
      if (e.who === own) tone(97, 77, 0.18, 0.12);
      break;
  }
}
