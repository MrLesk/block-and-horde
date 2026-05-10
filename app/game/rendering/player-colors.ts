export interface PlayerPresentationColors {
  body: number
  accent: number
  visor: number
  visorGlow: number
}

export const PLAYER_PRESENTATION_ACCENTS = [
  0x34d8c0,
  0xf0b64d,
  0xff675c,
  0x67d8ff,
  0x9fffd0,
  0xff8faf,
  0xa78bfa,
  0xff9b35,
  0x5da9ff,
  0xf472b6,
  0x84cc16,
  0xffd166,
  0x00b8a9,
  0xc084fc,
  0xef4444,
  0xe6e7a4,
] as const

const PLAYER_BODY_MIX_TARGET = 0x101718

export function playerPresentationColors(playerColorIndex: number): PlayerPresentationColors {
  const normalizedIndex = Math.max(0, Math.floor(playerColorIndex))
  const accentBase = PLAYER_PRESENTATION_ACCENTS[normalizedIndex % PLAYER_PRESENTATION_ACCENTS.length]!
  const shadeCycle = Math.floor(normalizedIndex / PLAYER_PRESENTATION_ACCENTS.length)
  const accent = shadeCycle === 0
    ? accentBase
    : scaleHexColor(accentBase, Math.max(0.52, 1 - shadeCycle * 0.16))

  return {
    accent,
    body: mixHexColor(accent, PLAYER_BODY_MIX_TARGET, 0.76),
    visor: mixHexColor(accent, 0xffffff, 0.42),
    visorGlow: mixHexColor(accent, 0x000000, 0.16),
  }
}

export function colorToCssHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`
}

function scaleHexColor(color: number, scale: number): number {
  const channels = hexChannels(color)

  return channelsToHex(
    Math.round(channels.r * scale),
    Math.round(channels.g * scale),
    Math.round(channels.b * scale),
  )
}

function mixHexColor(color: number, target: number, targetWeight: number): number {
  const sourceChannels = hexChannels(color)
  const targetChannels = hexChannels(target)
  const sourceWeight = 1 - targetWeight

  return channelsToHex(
    Math.round(sourceChannels.r * sourceWeight + targetChannels.r * targetWeight),
    Math.round(sourceChannels.g * sourceWeight + targetChannels.g * targetWeight),
    Math.round(sourceChannels.b * sourceWeight + targetChannels.b * targetWeight),
  )
}

function hexChannels(color: number): { r: number, g: number, b: number } {
  return {
    r: (color >> 16) & 0xff,
    g: (color >> 8) & 0xff,
    b: color & 0xff,
  }
}

function channelsToHex(r: number, g: number, b: number): number {
  return (r << 16) | (g << 8) | b
}
