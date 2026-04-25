export const CLOUDFLARE_REALTIME_TURN_KEY_ID = 'CLOUDFLARE_REALTIME_TURN_KEY_ID'
export const CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN = 'CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN'
export const CLOUDFLARE_REALTIME_TURN_TTL_SECONDS = 'CLOUDFLARE_REALTIME_TURN_TTL_SECONDS'
export const CLOUDFLARE_REALTIME_TURN_MAX_TTL_SECONDS = 172_800

const cloudflareTurnEndpoint = 'https://rtc.live.cloudflare.com/v1/turn/keys'

export interface TurnCredentialEnv {
  CLOUDFLARE_REALTIME_TURN_KEY_ID?: string
  CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN?: string
  CLOUDFLARE_REALTIME_TURN_TTL_SECONDS?: string
}

export interface IceServerConfiguration {
  iceServers: RTCIceServer[]
  iceConfigExpiresAt: string
}

export type IceServerConfigurationProvider = () => Promise<IceServerConfiguration>

export class TurnConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TurnConfigurationError'
  }
}

interface TurnRuntimeConfig {
  keyId: string
  apiToken: string
  ttlSeconds: number
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

export function readTurnRuntimeConfig(env: TurnCredentialEnv): TurnRuntimeConfig {
  const keyId = readRequiredEnv(env, CLOUDFLARE_REALTIME_TURN_KEY_ID)
  const apiToken = readRequiredEnv(env, CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN)
  const ttlValue = readRequiredEnv(env, CLOUDFLARE_REALTIME_TURN_TTL_SECONDS)
  const ttlSeconds = Number(ttlValue)

  if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0 || ttlSeconds > CLOUDFLARE_REALTIME_TURN_MAX_TTL_SECONDS) {
    throw new TurnConfigurationError(`${CLOUDFLARE_REALTIME_TURN_TTL_SECONDS} must be a positive integer no greater than ${CLOUDFLARE_REALTIME_TURN_MAX_TTL_SECONDS}.`)
  }

  return {
    keyId,
    apiToken,
    ttlSeconds,
  }
}

export function validateTurnRuntimeConfig(env: TurnCredentialEnv): TurnConfigurationError | null {
  try {
    readTurnRuntimeConfig(env)
    return null
  } catch (error) {
    return error instanceof TurnConfigurationError
      ? error
      : new TurnConfigurationError('Cloudflare Realtime TURN configuration is invalid.')
  }
}

export async function generateCloudflareTurnIceServerConfiguration(
  env: TurnCredentialEnv,
  fetcher: Fetcher = globalThis,
  now: () => number = () => Date.now(),
): Promise<IceServerConfiguration> {
  const config = readTurnRuntimeConfig(env)
  const response = await fetcher.fetch(`${cloudflareTurnEndpoint}/${encodeURIComponent(config.keyId)}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ttl: config.ttlSeconds }),
  })

  if (response.status !== 201) {
    throw new TurnConfigurationError('Cloudflare Realtime TURN credential generation failed.')
  }

  const body: unknown = await response.json()
  if (!isRecord(body) || !Array.isArray(body.iceServers)) {
    throw new TurnConfigurationError('Cloudflare Realtime TURN returned invalid ICE server configuration.')
  }

  return {
    iceServers: body.iceServers.map(readIceServer),
    iceConfigExpiresAt: new Date(now() + config.ttlSeconds * 1000).toISOString(),
  }
}

function readRequiredEnv(env: TurnCredentialEnv, name: keyof TurnCredentialEnv): string {
  const value = env[name]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TurnConfigurationError(`${name} is required.`)
  }
  return value.trim()
}

function readIceServer(value: unknown): RTCIceServer {
  if (!isRecord(value)) {
    throw new TurnConfigurationError('Cloudflare Realtime TURN returned an invalid ICE server entry.')
  }

  const urls = readIceServerUrls(value.urls)
  const hasUsername = Object.hasOwn(value, 'username')
  const hasCredential = Object.hasOwn(value, 'credential')

  if (!hasUsername && !hasCredential) {
    return { urls }
  }
  if (typeof value.username === 'string' && typeof value.credential === 'string') {
    return {
      urls,
      username: value.username,
      credential: value.credential,
    }
  }

  throw new TurnConfigurationError('Cloudflare Realtime TURN returned incomplete ICE server credentials.')
}

function readIceServerUrls(value: unknown): string | string[] {
  if (typeof value === 'string' && value !== '') {
    return value
  }
  if (Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string' && item !== '')) {
    return value
  }
  throw new TurnConfigurationError('Cloudflare Realtime TURN returned invalid ICE server URLs.')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
