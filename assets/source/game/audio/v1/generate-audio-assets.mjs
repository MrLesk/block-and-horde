import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const sampleRate = 44_100
const outputDir = resolve('public/assets/game/v1/audio')

const assets = {
  explosion: { duration: 0.52, base: 76, end: 34, noise: 0.55, tone: 0.7 },
  hit: { duration: 0.16, base: 170, end: 82, noise: 0.68, tone: 0.42 },
  impact: { duration: 0.11, base: 360, end: 190, noise: 0.62, tone: 0.36 },
  pickup: { duration: 0.22, base: 520, end: 880, noise: 0.05, tone: 0.68 },
  'player-downed': { duration: 0.42, base: 180, end: 74, noise: 0.28, tone: 0.66 },
  revive: { duration: 0.36, base: 320, end: 760, noise: 0.04, tone: 0.62 },
  'wave-clear': { duration: 0.48, base: 280, end: 690, noise: 0.08, tone: 0.64 },
  'wave-start': { duration: 0.4, base: 240, end: 118, noise: 0.22, tone: 0.58 },
  'weapon-grenade': { duration: 0.2, base: 118, end: 64, noise: 0.5, tone: 0.58 },
  'weapon-sidearm': { duration: 0.1, base: 540, end: 210, noise: 0.52, tone: 0.46 },
  'weapon-scattergun': { duration: 0.18, base: 260, end: 94, noise: 0.78, tone: 0.58 },
}

await mkdir(outputDir, { recursive: true })

for (const [name, profile] of Object.entries(assets)) {
  await writeFile(resolve(outputDir, `${name}.wav`), makeWav(profile))
}

function makeWav(profile) {
  const sampleCount = Math.floor(profile.duration * sampleRate)
  const pcm = Buffer.alloc(sampleCount * 2)
  let seed = 0x2f6e2b1
  let phase = 0

  for (let sample = 0; sample < sampleCount; sample += 1) {
    const progress = sample / Math.max(1, sampleCount - 1)
    const envelope = Math.sin(Math.PI * Math.min(1, progress / 0.08))
      * (1 - progress) ** 2.4
    const frequency = profile.base + (profile.end - profile.base) * progress

    phase += frequency / sampleRate
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0

    const noise = ((seed / 0xffffffff) * 2 - 1) * profile.noise
    const tone = Math.sin(phase * Math.PI * 2) * profile.tone
    const click = progress < 0.025 ? (1 - progress / 0.025) * 0.75 : 0
    const value = clamp((tone + noise + click) * envelope * 0.72, -1, 1)

    pcm.writeInt16LE(Math.round(value * 32767), sample * 2)
  }

  return wavBuffer(pcm)
}

function wavBuffer(pcm) {
  const buffer = Buffer.alloc(44 + pcm.length)

  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + pcm.length, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(pcm.length, 40)
  pcm.copy(buffer, 44)

  return buffer
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}
