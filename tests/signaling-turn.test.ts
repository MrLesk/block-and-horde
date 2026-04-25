import { describe, expect, it } from 'vitest'

import {
  CLOUDFLARE_REALTIME_TURN_MAX_TTL_SECONDS,
  TurnConfigurationError,
  generateCloudflareTurnIceServerConfiguration,
  validateTurnRuntimeConfig,
} from '../server/cloudflare/signaling/turn'

const env = {
  CLOUDFLARE_REALTIME_TURN_KEY_ID: 'turn-key-id',
  CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN: 'turn-api-token',
  CLOUDFLARE_REALTIME_TURN_TTL_SECONDS: '86400',
}

describe('Cloudflare Realtime TURN configuration', () => {
  it('requires server-side TURN key id, API token, and TTL configuration', () => {
    expect(validateTurnRuntimeConfig(env)).toBeNull()
    expect(validateTurnRuntimeConfig({
      ...env,
      CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN: '',
    })).toBeInstanceOf(TurnConfigurationError)
    expect(validateTurnRuntimeConfig({
      ...env,
      CLOUDFLARE_REALTIME_TURN_TTL_SECONDS: '0',
    })).toBeInstanceOf(TurnConfigurationError)
    expect(validateTurnRuntimeConfig({
      ...env,
      CLOUDFLARE_REALTIME_TURN_TTL_SECONDS: String(CLOUDFLARE_REALTIME_TURN_MAX_TTL_SECONDS),
    })).toBeNull()
    expect(validateTurnRuntimeConfig({
      ...env,
      CLOUDFLARE_REALTIME_TURN_TTL_SECONDS: String(CLOUDFLARE_REALTIME_TURN_MAX_TTL_SECONDS + 1),
    })).toBeInstanceOf(TurnConfigurationError)
  })

  it('generates sanitized short-lived ICE server configuration through Cloudflare Realtime TURN', async () => {
    const requests: { input: RequestInfo | URL, init?: RequestInit }[] = []
    const fetcher = {
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        requests.push({ input, init })
        return Response.json({
          iceServers: [
            {
              urls: ['stun:stun.cloudflare.com:3478'],
              ignored: 'metadata',
            },
            {
              urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
              username: 'short-lived-user',
              credential: 'short-lived-credential',
              ignored: 'metadata',
            },
          ],
        }, { status: 201 })
      },
    }

    const config = await generateCloudflareTurnIceServerConfiguration(env, fetcher, () => 1_000)

    expect(requests).toHaveLength(1)
    expect(String(requests[0]?.input)).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/turn-key-id/credentials/generate-ice-servers')
    expect(requests[0]?.init).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer turn-api-token',
        'Content-Type': 'application/json',
      },
      body: '{"ttl":86400}',
    })
    expect(config).toEqual({
      iceServers: [
        { urls: ['stun:stun.cloudflare.com:3478'] },
        {
          urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
          username: 'short-lived-user',
          credential: 'short-lived-credential',
        },
      ],
      iceConfigExpiresAt: '1970-01-02T00:00:01.000Z',
    })
    expect(JSON.stringify(config)).not.toContain('turn-key-id')
    expect(JSON.stringify(config)).not.toContain('turn-api-token')
  })

  it('rejects failed Cloudflare Realtime TURN credential responses', async () => {
    await expect(generateCloudflareTurnIceServerConfiguration(env, {
      async fetch(): Promise<Response> {
        return new Response('Unauthorized', { status: 401 })
      },
    })).rejects.toThrow(TurnConfigurationError)
  })
})
